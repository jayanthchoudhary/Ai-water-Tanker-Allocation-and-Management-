"""Comprehensive verification suite for ML demand prediction, OR-Tools routing, and FastAPI endpoints."""

from datetime import date, datetime, timedelta
from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from core.database import Base
from core.security import create_access_token
from main import app
from models.models import Allocation, Customer, Delivery, DemandPrediction, Driver, Location, Operator, Order, Tanker
from models.user import User
from ml.data_collector import collect_demand_data
from ml.predictor import generate_forecasts, get_daily_and_weekly_series, get_model_overview
from ml.preprocessor import prepare_ml_dataset
from services.geocoding_service import _build_progressive_queries, geocode_address, suggest_addresses
from services.osrm_service import haversine_km
from services.route_optimizer import optimize_tanker_routes


def _build_isolated_session():
    eng = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=eng)
    Session = sessionmaker(bind=eng)
    return Session()


def test_ml_data_cleaning_and_chronological_split():
    raw_df, meta = collect_demand_data(force_refresh=False, prefer_external=True)
    assert meta["source_type"] == "external_soweki_zenodo"
    assert meta["last_year_rows"] > 100000

    ds = prepare_ml_dataset(raw_df, meta, train_ratio=0.80)
    assert ds.cleaning_report["clean_zone_days"] > 3000
    assert ds.cleaning_report["dropped_documented_anomaly_days"] > 0
    # Strict chronological split: all training dates precede all test dates
    assert ds.train_df["date"].max() < ds.test_df["date"].min()


def test_trained_models_comparison_and_forecast():
    ov = get_model_overview()
    names = {m["model_name"] for m in ov["model_comparison"]}
    assert names == {"Linear Regression", "Random Forest", "XGBoost"}
    selected = [m for m in ov["model_comparison"] if m["selected"]]
    assert len(selected) == 1
    assert selected[0]["r2"] > 0.90

    forecasts = generate_forecasts(horizon_days=7)
    assert len(forecasts) == 7 * 11
    assert all(f["predicted_demand_L"] >= 0 for f in forecasts)

    series = get_daily_and_weekly_series(horizon_days=30)
    assert len(series["daily"]) > 10
    assert len(series["weekly"]) >= 4
    assert len(series["monthly"]) >= 6
    assert series["monthly"][-1]["is_next_month"] is True
    assert series["monthly"][-1]["month"] == series["next_month"]
    assert len(series["selectable_months"]["forecast_months"]) == 12
    assert len(series["area_wise"]) == 11
    assert series["next_month_summary"]["highest_area"]["next_month_demand_L"] >= series["next_month_summary"]["lowest_area"]["next_month_demand_L"]

    custom_month = get_daily_and_weekly_series(horizon_days=30, target_month="2027-05")
    assert custom_month["selected_month"] == "2027-05"
    assert custom_month["selected_month_label"] == "May 2027"
    assert custom_month["monthly"][-1]["month"] == "2027-05"


def test_ortools_multistop_capacity_and_emergency_priority():
    db = _build_isolated_session()
    try:
        # Users
        u_admin = User(id=1, name="Admin", email="a@test.com", password_hash="x", role="admin", status="active")
        u_cust = User(id=2, name="Cust", email="c@test.com", password_hash="x", role="customer", status="active")
        u_drv = User(id=3, name="Driver1", email="d1@test.com", password_hash="x", role="driver", status="active")
        db.add_all([u_admin, u_cust, u_drv])
        db.flush()

        cust = Customer(id=1, user_id=2, address="Bangalore")
        drv = Driver(
            id=1,
            user_id=3,
            license_number="KA01-1234",
            license_expiry=date(2030, 1, 1),
            experience_years=5,
            availability_status="available",
            is_online=True,
            current_latitude=12.8452,
            current_longitude=77.6602,
            rating=4.9,
        )
        loc_depot = Location(id=1, address="E-City Depot", area="Electronic City", city="Bangalore", latitude=12.8452, longitude=77.6602)
        loc_near = Location(id=2, address="Order Near", area="HSR Layout", city="Bangalore", latitude=12.9121, longitude=77.6446)
        loc_far = Location(id=3, address="Order Far", area="Koramangala", city="Bangalore", latitude=12.9352, longitude=77.6245)
        loc_big = Location(id=4, address="Order Huge", area="Whitefield", city="Bangalore", latitude=12.9698, longitude=77.7500)
        db.add_all([cust, drv, loc_depot, loc_near, loc_far, loc_big])
        db.flush()

        tanker = Tanker(
            id=1,
            vehicle_number="KA51AB1001",
            capacity_litres=12000,
            current_location_id=1,
            current_latitude=12.8452,
            current_longitude=77.6602,
            status="available",
            assigned_driver_id=1,
        )
        db.add(tanker)

        # 2 orders fit inside 12,000 L (5,000 + 6,000 = 11,000), 1 oversized (15,000) cannot fit
        now = datetime.utcnow()
        o1 = Order(id=1, customer_id=1, delivery_location_id=2, quantity_litres=5000, purpose="residential", priority="normal", is_emergency=False, requested_datetime=now, status="pending")
        o2 = Order(id=2, customer_id=1, delivery_location_id=3, quantity_litres=6000, purpose="hospital", priority="critical", is_emergency=True, requested_datetime=now, status="pending")
        o3 = Order(id=3, customer_id=1, delivery_location_id=4, quantity_litres=15000, purpose="industrial", priority="low", is_emergency=False, requested_datetime=now, status="pending")
        db.add_all([o1, o2, o3])
        db.commit()

        res = optimize_tanker_routes(db, current_user_id=1, commit=True)
        assert res["summary"]["allocated"] == 2
        assert res["summary"]["unallocated"] == 1
        assert len(res["routes"]) == 1
        route = res["routes"][0]
        assert len(route["stops"]) == 2
        assert route["total_load_litres"] == 11000
        # Oversized order must be in unserved_requests
        assert res["unserved_requests"][0]["order_id"] == 3
        assert res["unserved_requests"][0]["status"] == "insufficient_capacity"
        # Emergency order should be prioritized first in sequence
        assert route["stops"][0]["order_id"] == 2
        assert route["stops"][0]["stop_sequence"] == 1
        assert route["stops"][1]["order_id"] == 1
        assert route["stops"][1]["stop_sequence"] == 2
    finally:
        db.close()


def test_ortools_capacity_drop_keeps_emergency_over_normal():
    db = _build_isolated_session()
    try:
        u_admin = User(id=1, name="Admin", email="a@test.com", password_hash="x", role="admin", status="active")
        u_cust = User(id=2, name="Cust", email="c@test.com", password_hash="x", role="customer", status="active")
        u_drv = User(id=3, name="Driver1", email="d1@test.com", password_hash="x", role="driver", status="active")
        db.add_all([u_admin, u_cust, u_drv])
        db.flush()
        db.add(Customer(id=1, user_id=2, address="Bangalore"))
        db.add(Driver(id=1, user_id=3, license_number="KA01-9999", license_expiry=date(2030, 1, 1), availability_status="available", is_online=True))
        db.add(Location(id=1, address="HSR", area="HSR Layout", city="Bangalore", latitude=12.9121, longitude=77.6446))
        db.add(Location(id=2, address="BTM", area="BTM Layout", city="Bangalore", latitude=12.9166, longitude=77.6101))
        db.add(Tanker(id=1, vehicle_number="KA51CD2002", capacity_litres=8000, current_latitude=12.8452, current_longitude=77.6602, status="available", assigned_driver_id=1))
        now = datetime.utcnow()
        # Both individually <= 8000, together 11000 > 8000 -> OR-Tools must keep emergency order 2 and drop normal order 1
        db.add(Order(id=1, customer_id=1, delivery_location_id=1, quantity_litres=5000, purpose="residential", priority="normal", is_emergency=False, requested_datetime=now, status="pending"))
        db.add(Order(id=2, customer_id=1, delivery_location_id=2, quantity_litres=6000, purpose="hospital", priority="critical", is_emergency=True, requested_datetime=now, status="pending"))
        db.commit()

        res = optimize_tanker_routes(db, current_user_id=1, commit=False)
        assert res["summary"]["allocated"] == 1
        assert res["summary"]["unallocated"] == 1
        served_ids = [a["order_id"] for a in res["allocations"] if a["status"] == "allocated"]
        assert served_ids == [2]
        assert res["unserved_requests"][0]["order_id"] == 1
    finally:
        db.close()


def test_geocoding_fallback_catalog_and_haversine():
    geo = geocode_address("Chandapura Circle, Bangalore", use_nominatim=False)
    assert geo["city"] == "Bangalore"
    assert abs(geo["lat"] - 12.800904) < 0.05

    for vbhc_query in ["VBHC", "VBHC, Bangalore", "vbhc vaibhav chandapur banglore", "banglore VBHC vabhiava banglore"]:
        v = geocode_address(vbhc_query, use_nominatim=False)
        assert v["city"] == "Bangalore"
        assert abs(v["lat"] - 12.757051) < 0.002
        assert abs(v["lon"] - 77.702466) < 0.002

    assert haversine_km(12.8016, 77.7024, 12.8452, 77.6602) > 5.0


def test_fastapi_endpoints_against_configured_db():
    client = TestClient(app)
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "healthy"

    # Issue short-lived token using a read-only query of an existing admin user
    from core.database import SessionLocal
    db = SessionLocal()
    try:
        admin_user = db.query(User).filter(User.role == "admin", User.status == "active").first()
        if not admin_user:
            pytest.skip("No active admin user in active database")
        token = create_access_token({"sub": admin_user.id, "role": admin_user.role})
    finally:
        db.close()

    headers = {"Authorization": f"Bearer {token}"}

    r_ov = client.get("/api/predictions/overview", headers=headers)
    assert r_ov.status_code == 200
    assert len(r_ov.json()["model_info"]["model_comparison"]) == 3

    r_daily = client.get("/api/predictions/daily", headers=headers)
    assert r_daily.status_code == 200
    assert len(r_daily.json()) > 0

    r_monthly = client.get("/api/predictions/monthly?month=2027-05", headers=headers)
    assert r_monthly.status_code == 200
    assert len(r_monthly.json()) >= 6
    assert r_monthly.json()[-1]["month"] == "2027-05"

    r_dash = client.get("/api/analytics/dashboard", headers=headers)
    assert r_dash.status_code == 200
    assert "demand" in r_dash.json()

    r_an_ov = client.get("/api/analytics/overview?date_range=6months", headers=headers)
    assert r_an_ov.status_code == 200
    an_data = r_an_ov.json()
    assert an_data["summary"]["total_orders"] >= 0
    assert "tanker_utilization" in an_data
    assert len(an_data["historical_zone_demand"]) == 11

    assert client.get("/api/analytics/orders/trends?date_range=6months", headers=headers).status_code == 200
    assert client.get("/api/analytics/demand/area", headers=headers).status_code == 200
    assert client.get("/api/analytics/tankers/utilization", headers=headers).status_code == 200
    assert client.get("/api/analytics/deliveries/performance", headers=headers).status_code == 200

    r_routes = client.get("/api/allocations/routes", headers=headers)
    assert r_routes.status_code == 200
    assert "routes" in r_routes.json()

    r_opt = client.post("/api/allocations/optimize", json={"commit": False}, headers=headers)
    assert r_opt.status_code == 200
    assert r_opt.json()["solver"] == "google_ortools_cvrp"
    assert r_opt.json()["committed"] is False

    r_del = client.get("/api/deliveries/active", headers=headers)
    assert r_del.status_code == 200

    r_sug = client.get("/api/orders/geocode/suggest?q=VBHC", headers=headers)
    assert r_sug.status_code == 200
    assert len(r_sug.json()["suggestions"]) >= 1
    assert any("VBHC" in s["display_name"] for s in r_sug.json()["suggestions"])


def test_multistop_delivery_completion_and_live_gps_sync():
    """Verify multi-stop tanker release logic and live driver->tanker GPS synchronization."""
    from api.deliveries import update_delivery_status
    from api.drivers import DriverLocationUpdate, update_my_gps_location

    db = _build_isolated_session()
    try:
        u_drv = User(id=10, name="GPS Driver", email="gps@test.com", password_hash="x", role="driver", status="active")
        u_cust = User(id=11, name="Cust", email="c2@test.com", password_hash="x", role="customer", status="active")
        db.add_all([u_drv, u_cust])
        db.flush()

        cust = Customer(id=1, user_id=11, address="Bangalore")
        drv = Driver(id=1, user_id=10, license_number="KA01-GPS1", license_expiry=date(2030, 1, 1), availability_status="on_duty")
        loc1 = Location(id=1, address="Stop 1", area="HSR Layout", city="Bangalore", latitude=12.9121, longitude=77.6446)
        loc2 = Location(id=2, address="Stop 2", area="BTM Layout", city="Bangalore", latitude=12.9166, longitude=77.6101)
        db.add_all([cust, drv, loc1, loc2])
        db.flush()

        tanker = Tanker(id=1, vehicle_number="KA51GPS1", capacity_litres=12000, status="in_transit", assigned_driver_id=1)
        db.add(tanker)
        now = datetime.utcnow()
        o1 = Order(id=1, customer_id=1, delivery_location_id=1, quantity_litres=5000, requested_datetime=now, status="allocated")
        o2 = Order(id=2, customer_id=1, delivery_location_id=2, quantity_litres=5000, requested_datetime=now, status="allocated")
        db.add_all([o1, o2])
        db.flush()

        a1 = Allocation(id=1, order_id=1, tanker_id=1, driver_id=1, allocation_status="active", route_sequence=1)
        a2 = Allocation(id=2, order_id=2, tanker_id=1, driver_id=1, allocation_status="active", route_sequence=2)
        db.add_all([a1, a2])
        db.flush()

        d1 = Delivery(id=1, order_id=1, allocation_id=1, tanker_id=1, driver_id=1, destination_location_id=1, delivery_status="scheduled", route_sequence=1)
        d2 = Delivery(id=2, order_id=2, allocation_id=2, tanker_id=1, driver_id=1, destination_location_id=2, delivery_status="scheduled", route_sequence=2)
        db.add_all([d1, d2])
        db.commit()

        # 1. Live GPS ping updates both driver and assigned tanker coordinates
        gps_res = update_my_gps_location(DriverLocationUpdate(latitude=12.9001, longitude=77.6502), db=db, current_user=u_drv)
        assert gps_res["success"] is True
        db.refresh(tanker)
        assert abs(float(tanker.current_latitude) - 12.9001) < 1e-4

        # 2. Completing Stop 1 keeps tanker in_transit and driver on_duty because Stop 2 remains
        update_delivery_status(1, {"status": "completed"}, db=db, current_user=u_drv)
        db.refresh(tanker)
        db.refresh(drv)
        assert tanker.status == "in_transit"
        assert drv.availability_status == "on_duty"

        # 3. Completing Stop 2 releases both tanker and driver to available
        update_delivery_status(2, {"status": "completed"}, db=db, current_user=u_drv)
        db.refresh(tanker)
        db.refresh(drv)
        db.refresh(a2)
        assert tanker.status == "available"
        assert drv.availability_status == "available"
        assert a2.allocation_status == "completed"
    finally:
        db.close()


def test_progressive_geocoding_and_address_suggestions():
    noisy = "Flat 12, near temple, Electronic City, Bangalore"
    queries = _build_progressive_queries(noisy)
    assert len(queries) >= 2
    assert queries[0] == noisy
    assert "Electronic City, Bangalore" in queries

    geo = geocode_address(noisy, use_nominatim=False)
    assert geo["city"] == "Bangalore"
    assert abs(geo["lat"] - 12.8452) < 0.02

    suggestions = suggest_addresses("VBHC", limit=5, use_nominatim=False)
    assert len(suggestions) >= 1
    assert any("VBHC Vaibhava" in item["display_name"] for item in suggestions)
    # Deduplicated coordinates
    coords = [(round(s["lat"], 4), round(s["lon"], 4)) for s in suggestions]
    assert len(coords) == len(set(coords))


def test_live_driver_gps_updates_order_delivery_and_operator_eta():
    """Verify live driver GPS propagates to customer orders, active deliveries, and hub operator endpoints."""
    from api.deliveries import get_active_deliveries
    from api.drivers import DriverLocationUpdate, update_my_gps_location
    from api.operators import get_my_operator_hub
    from api.orders import list_orders

    db = _build_isolated_session()
    try:
        u_admin = User(id=1, name="Admin", email="admin@test.com", password_hash="x", role="admin", status="active")
        u_op = User(id=2, name="Hub Op", email="op@test.com", password_hash="x", role="operator", status="active")
        u_drv = User(id=3, name="Live Driver", email="drv@test.com", password_hash="x", phone="+91-9000011111", role="driver", status="active")
        u_cust = User(id=4, name="End Customer", email="cust@test.com", password_hash="x", role="customer", status="active")
        db.add_all([u_admin, u_op, u_drv, u_cust])
        db.flush()

        op = Operator(id=1, user_id=2, zone="Whitefield", hub_address="Whitefield Hub", contact_phone="+91-9000022222")
        cust = Customer(id=1, user_id=4, address="Whitefield Main Rd")
        drv = Driver(
            id=1,
            user_id=3,
            assigned_operator_id=1,
            zone="Whitefield",
            license_number="KA01-LIVE1",
            license_expiry=date(2030, 1, 1),
            availability_status="on_duty",
            is_online=True,
        )
        loc = Location(id=1, address="ITPL Gate, Whitefield", area="Whitefield", city="Bangalore", latitude=12.9850, longitude=77.7360)
        db.add_all([op, cust, drv, loc])
        db.flush()

        tanker = Tanker(id=1, vehicle_number="KA01-TRK1", capacity_litres=12000, status="in_transit", assigned_driver_id=1, assigned_operator_id=1)
        db.add(tanker)
        now = datetime.utcnow()
        order = Order(
            id=1,
            customer_id=1,
            delivery_location_id=1,
            assigned_operator_id=1,
            zone="Whitefield",
            quantity_litres=6000,
            requested_datetime=now,
            status="in_transit",
        )
        db.add(order)
        db.flush()

        alloc = Allocation(id=1, order_id=1, tanker_id=1, driver_id=1, allocation_status="active", route_sequence=1)
        db.add(alloc)
        db.flush()

        delivery = Delivery(id=1, order_id=1, allocation_id=1, tanker_id=1, driver_id=1, destination_location_id=1, delivery_status="en_route_delivery", route_sequence=1)
        db.add(delivery)
        db.commit()

        gps_res = update_my_gps_location(
            DriverLocationUpdate(latitude=12.9698, longitude=77.7100),
            db=db,
            current_user=u_drv,
        )
        assert gps_res["success"] is True
        assert gps_res["live_distance_km"] is not None and gps_res["live_distance_km"] > 0
        assert gps_res["live_eta_min"] is not None and gps_res["live_eta_min"] > 0

        # Customer & Admin order tracking read same live driver GPS + ETA
        for viewer in (u_cust, u_admin):
            orders_res = list_orders(
                status=None,
                priority=None,
                customer_id=None,
                operator_id=None,
                zone=None,
                search=None,
                page=1,
                page_size=50,
                db=db,
                current_user=viewer,
            )
            assert orders_res["total"] == 1
            ti = orders_res["orders"][0].tracking_info
            assert ti["has_live_gps"] is True
            assert abs(ti["driver_coords"]["lat"] - 12.9698) < 1e-4
            assert abs(ti["driver_coords"]["lon"] - 77.7100) < 1e-4
            assert ti["driver_phone"] == "+91-9000011111"
            assert ti["estimated_travel_min"] > 0
            assert ti["last_gps_update"] is not None

        # Operator scoped active deliveries & hub overview show live driver GPS + ETA
        op_deliveries = get_active_deliveries(include_routes=True, db=db, current_user=u_op)
        assert len(op_deliveries) == 1
        assert op_deliveries[0]["has_live_gps"] is True
        assert abs(op_deliveries[0]["driver_coords"]["lat"] - 12.9698) < 1e-4
        assert op_deliveries[0]["driver_phone"] == "+91-9000011111"
        assert op_deliveries[0]["estimated_travel_min"] > 0
        assert op_deliveries[0]["gps_updated_at"] is not None

        hub_res = get_my_operator_hub(db=db, current_user=u_op)
        assert hub_res["drivers"][0]["has_live_gps"] is True
        assert abs(hub_res["drivers"][0]["current_latitude"] - 12.9698) < 1e-4
        alloc_info = hub_res["orders"][0]["allocation"]
        assert alloc_info["has_live_gps"] is True
        assert alloc_info["driver_phone"] == "+91-9000011111"
        assert alloc_info["estimated_distance_km"] > 0
        assert alloc_info["estimated_travel_min"] > 0
    finally:
        db.close()


def test_zero_touch_order_automation_and_queue_handoff():
    """
    Verify zero-touch end-to-end order automation:
    Customer order -> auto-matches Regional Operator Hub -> auto-assigns available Driver & Tanker.
    If fleet is busy, confirms order in hub queue -> auto-dispatches immediately when a delivery completes.
    """
    from api.deliveries import update_delivery_status
    from api.orders import OrderCreate, create_order

    db = _build_isolated_session()
    try:
        u_op1 = User(id=1, name="Chandapura Op", email="op1@test.com", password_hash="x", role="operator", status="active")
        u_op2 = User(id=2, name="Whitefield Op", email="op2@test.com", password_hash="x", role="operator", status="active")
        u_drv1 = User(id=3, name="CH Driver", email="d1@test.com", password_hash="x", phone="+91-9000033333", role="driver", status="active")
        u_drv2 = User(id=4, name="WF Driver", email="d2@test.com", password_hash="x", phone="+91-9000044444", role="driver", status="active")
        u_cust = User(id=5, name="WF Customer", email="cust2@test.com", password_hash="x", role="customer", status="active")
        db.add_all([u_op1, u_op2, u_drv1, u_drv2, u_cust])
        db.flush()

        op1 = Operator(id=1, user_id=1, zone="Chandapura", hub_address="Chandapura Circle, Bangalore")
        op2 = Operator(id=2, user_id=2, zone="Whitefield", hub_address="ITPL, Whitefield, Bangalore")
        cust = Customer(id=1, user_id=5, address="Whitefield")
        drv1 = Driver(id=1, user_id=3, assigned_operator_id=1, zone="Chandapura", license_number="KA01-CH1", license_expiry=date(2030, 1, 1), availability_status="on_duty", is_online=True)
        drv2 = Driver(id=2, user_id=4, assigned_operator_id=2, zone="Whitefield", license_number="KA01-WF1", license_expiry=date(2030, 1, 1), availability_status="available", is_online=True)
        tnk1 = Tanker(id=1, vehicle_number="KA01-CH1", capacity_litres=8000, status="in_transit", assigned_operator_id=1, zone="Chandapura", assigned_driver_id=1)
        tnk2 = Tanker(id=2, vehicle_number="KA01-WF1", capacity_litres=10000, status="available", assigned_operator_id=2, zone="Whitefield", assigned_driver_id=2)
        loc1 = Location(id=1, address="ITPL Main Road, Whitefield", area="Whitefield", city="Bangalore", latitude=12.9850, longitude=77.7360)
        loc2 = Location(id=2, address="Hope Farm Junction, Whitefield", area="Whitefield", city="Bangalore", latitude=12.9830, longitude=77.7520)
        db.add_all([op1, op2, cust, drv1, drv2, tnk1, tnk2, loc1, loc2])
        db.commit()

        now = datetime.utcnow()
        # 1. Customer places Order #1: auto-matched to Whitefield Op & auto-dispatched to WF Driver + KA01-WF1
        res1 = create_order(
            OrderCreate(
                delivery_location_id=1,
                quantity_litres=6000,
                purpose="residential",
                priority="normal",
                requested_datetime=now,
                address="ITPL Main Road, Whitefield",
            ),
            db=db,
            current_user=u_cust,
        )
        assert res1["assigned_operator_id"] == 2
        assert res1["zone"] == "Whitefield"
        assert res1["status"] == "allocated"
        assert res1["automation_info"]["dispatched"] is True
        assert res1["automation_info"]["driver_name"] == "WF Driver"
        assert res1["automation_info"]["tanker_vehicle"] == "KA01-WF1"

        # 2. Customer places Order #2 while all compatible drivers & tankers are busy -> auto-confirmed in Whitefield Hub queue
        res2 = create_order(
            OrderCreate(
                delivery_location_id=2,
                quantity_litres=4000,
                purpose="residential",
                priority="high",
                requested_datetime=now,
                address="Hope Farm Junction, Whitefield",
            ),
            db=db,
            current_user=u_cust,
        )
        assert res2["assigned_operator_id"] == 2
        assert res2["zone"] == "Whitefield"
        assert res2["status"] == "confirmed"
        assert res2["automation_info"]["dispatched"] is False
        assert res2["automation_info"]["queued_in_hub"] is True

        # 3. WF Driver completes Delivery #1 -> freed driver & tanker automatically dispatch queued Order #2
        deliv1 = db.query(Delivery).filter(Delivery.order_id == res1["id"]).first()
        assert deliv1 is not None
        update_delivery_status(deliv1.id, {"status": "completed"}, db=db, current_user=u_drv2)

        order2_after = db.query(Order).filter(Order.id == res2["id"]).first()
        assert order2_after.status == "allocated"
        alloc2 = db.query(Allocation).filter(Allocation.order_id == res2["id"], Allocation.allocation_status == "active").first()
        assert alloc2 is not None
        assert alloc2.driver_id == 2
        assert alloc2.tanker_id == 2
    finally:
        db.close()


def test_operator_tanker_creation_and_hub_binding():
    """Verify operators can create and update tankers bound to their regional hub."""
    from api.tankers import TankerCreate, create_tanker, update_tanker

    db = _build_isolated_session()
    try:
        u_op = User(id=1, name="Hub Op", email="op@tanker.com", password_hash="x", role="operator", status="active")
        u_drv = User(id=2, name="Hub Driver", email="drv@tanker.com", password_hash="x", role="driver", status="active")
        db.add_all([u_op, u_drv])
        db.flush()

        op = Operator(id=1, user_id=1, zone="Electronic City", hub_address="Electronic City Phase 1, Bangalore")
        drv = Driver(id=1, user_id=2, assigned_operator_id=1, zone="Electronic City", license_number="KA01-EC99", license_expiry=date(2030, 1, 1), availability_status="available", is_online=True)
        db.add_all([op, drv])
        db.commit()

        created = create_tanker(
            TankerCreate(vehicle_number="ka01wt9001", capacity_litres=12000, fuel_type="diesel"),
            db=db,
            current_user=u_op,
        )
        assert created["vehicle_number"] == "KA01WT9001"
        assert created["zone"] == "Electronic City"
        assert created["status"] == "available"

        updated = update_tanker(
            created["id"],
            {"assigned_driver_id": 1, "capacity_litres": 15000},
            db=db,
            current_user=u_op,
        )
        assert updated["capacity_litres"] == 15000
        assert updated["assigned_driver_id"] == 1
        assert updated["driver_name"] == "Hub Driver"
    finally:
        db.close()


def test_per_hub_tanker_and_driver_isolation():
    """Verify each hub only sees its own tankers/drivers and reports exact per-hub availability counts."""
    from api.operators import get_my_operator_hub, list_operators
    from api.tankers import TankerCreate, create_tanker, list_tankers

    db = _build_isolated_session()
    try:
        u_admin = User(id=1, name="Admin", email="adm@hub.com", password_hash="x", role="admin", status="active")
        u_op1 = User(id=2, name="Hub CH", email="op1@hub.com", password_hash="x", role="operator", status="active")
        u_op2 = User(id=3, name="Hub WF", email="op2@hub.com", password_hash="x", role="operator", status="active")
        u_drv1 = User(id=4, name="CH Driver", email="d1@hub.com", password_hash="x", role="driver", status="active")
        u_drv2 = User(id=5, name="WF Driver", email="d2@hub.com", password_hash="x", role="driver", status="active")
        db.add_all([u_admin, u_op1, u_op2, u_drv1, u_drv2])
        db.flush()

        op1 = Operator(id=1, user_id=2, zone="Chandapura", hub_address="Chandapura Hub")
        op2 = Operator(id=2, user_id=3, zone="Whitefield", hub_address="Whitefield Hub")
        drv1 = Driver(id=1, user_id=4, assigned_operator_id=1, zone="Chandapura", license_number="KA-CH-1", license_expiry=date(2030, 1, 1), availability_status="available", is_online=True)
        drv2 = Driver(id=2, user_id=5, assigned_operator_id=2, zone="Whitefield", license_number="KA-WF-1", license_expiry=date(2030, 1, 1), availability_status="on_duty", is_online=True)
        # Legacy unassigned tanker without zone should never leak into any hub
        orphan_tanker = Tanker(id=99, vehicle_number="ORPHAN01", capacity_litres=10000, status="available", assigned_operator_id=None, zone=None)
        db.add_all([op1, op2, drv1, drv2, orphan_tanker])
        db.commit()

        # Hub 1 creates 2 tankers, Hub 2 creates 1 tanker
        create_tanker(TankerCreate(vehicle_number="KA01CH1001", capacity_litres=10000), db=db, current_user=u_op1)
        create_tanker(TankerCreate(vehicle_number="KA01CH1002", capacity_litres=8000, status="under_maintenance"), db=db, current_user=u_op1)
        create_tanker(TankerCreate(vehicle_number="KA01WF2001", capacity_litres=12000), db=db, current_user=u_op2)

        hub1 = get_my_operator_hub(db=db, current_user=u_op1)
        hub2 = get_my_operator_hub(db=db, current_user=u_op2)

        assert {t["vehicle_number"] for t in hub1["tankers"]} == {"KA01CH1001", "KA01CH1002"}
        assert {t["vehicle_number"] for t in hub2["tankers"]} == {"KA01WF2001"}
        assert hub1["kpis"]["total_tankers"] == 2
        assert hub1["kpis"]["available_tankers"] == 1
        assert hub1["kpis"]["total_drivers"] == 1
        assert hub1["kpis"]["available_drivers"] == 1

        assert hub2["kpis"]["total_tankers"] == 1
        assert hub2["kpis"]["available_tankers"] == 1
        assert hub2["kpis"]["total_drivers"] == 1
        assert hub2["kpis"]["available_drivers"] == 0

        op1_list = list_tankers(status=None, search=None, db=db, current_user=u_op1)
        assert {t["vehicle_number"] for t in op1_list["tankers"]} == {"KA01CH1001", "KA01CH1002"}

        ops_summary = {o.zone: o for o in list_operators(db=db, current_user=u_admin)}
        assert ops_summary["Chandapura"].active_tankers_count == 2
        assert ops_summary["Chandapura"].available_tankers_count == 1
        assert ops_summary["Chandapura"].available_drivers_count == 1
        assert ops_summary["Whitefield"].active_tankers_count == 1
        assert ops_summary["Whitefield"].available_drivers_count == 0
    finally:
        db.close()


def test_driver_online_visibility_1to1_and_daily_tanker_lock():
    """
    Verify:
    1. Operator only sees online drivers as available; offline drivers cannot be assigned.
    2. One driver can only hold ONE tanker (cannot be assigned to 2 tankers).
    3. Once assigned to a tanker today, driver/tanker cannot be swapped for the rest of today.
    4. After a calendar day passes, yesterday's link resets completely with no leftover driver mention.
    """
    from fastapi import HTTPException
    from api.drivers import DriverPresenceUpdate, update_my_presence
    from api.operators import get_my_operator_hub
    from api.tankers import TankerCreate, create_tanker, update_tanker

    db = _build_isolated_session()
    try:
        u_op = User(id=1, name="Op", email="op@rule.com", password_hash="x", role="operator", status="active")
        u_d1 = User(id=2, name="Online Drv", email="d1@rule.com", password_hash="x", role="driver", status="active")
        u_d2 = User(id=3, name="Offline Drv", email="d2@rule.com", password_hash="x", role="driver", status="active")
        db.add_all([u_op, u_d1, u_d2])
        db.flush()

        op = Operator(id=1, user_id=1, zone="Chandapura", hub_address="Chandapura Hub")
        d1 = Driver(id=1, user_id=2, assigned_operator_id=1, zone="Chandapura", license_number="KA-ON1", license_expiry=date(2030, 1, 1), availability_status="available", is_online=True)
        d2 = Driver(id=2, user_id=3, assigned_operator_id=1, zone="Chandapura", license_number="KA-OFF2", license_expiry=date(2030, 1, 1), availability_status="available", is_online=False)
        db.add_all([op, d1, d2])
        db.commit()

        # 1. Operator sees all hub drivers (Online Drv & Offline Drv), with only online counted as available
        hub = get_my_operator_hub(db=db, current_user=u_op)
        assert [d["name"] for d in hub["drivers"]] == ["Online Drv", "Offline Drv"]
        assert {d["name"]: d["is_online"] for d in hub["drivers"]} == {"Online Drv": True, "Offline Drv": False}
        assert hub["kpis"]["available_drivers"] == 1
        assert hub["kpis"]["online_drivers"] == 1
        assert hub["kpis"]["offline_drivers"] == 1
        assert hub["kpis"]["total_drivers"] == 2

        # Create 2 tankers
        t1 = create_tanker(TankerCreate(vehicle_number="KA01WT1001", capacity_litres=10000, assigned_driver_id=1), db=db, current_user=u_op)
        t2 = create_tanker(TankerCreate(vehicle_number="KA01WT1002", capacity_litres=5000), db=db, current_user=u_op)
        assert t1["is_driver_locked_today"] is True

        # 2. Cannot assign already-locked driver d1 to a 2nd tanker t2
        with pytest.raises(HTTPException) as exc_dup:
            update_tanker(t2["id"], {"assigned_driver_id": 1}, db=db, current_user=u_op)
        assert exc_dup.value.status_code == 400

        # Cannot assign offline driver d2 to t2 either
        with pytest.raises(HTTPException) as exc_off:
            update_tanker(t2["id"], {"assigned_driver_id": 2}, db=db, current_user=u_op)
        assert exc_off.value.status_code == 400

        # Bring d2 online -> persists even across logout and old last_seen_at until driver clicks Offline
        from api.auth import logout
        update_my_presence(DriverPresenceUpdate(is_online=True), db=db, current_user=u_d2)
        d2.last_seen_at = datetime.utcnow() - timedelta(hours=12)
        db.commit()
        logout()
        hub_after_online = get_my_operator_hub(db=db, current_user=u_op)
        assert hub_after_online["kpis"]["available_drivers"] == 2

        with pytest.raises(HTTPException) as exc_lock:
            update_tanker(t1["id"], {"assigned_driver_id": 2}, db=db, current_user=u_op)
        assert exc_lock.value.status_code == 400

        # Explicit Offline removes d2 from available pool
        update_my_presence(DriverPresenceUpdate(is_online=False), db=db, current_user=u_d2)
        hub_after_offline = get_my_operator_hub(db=db, current_user=u_op)
        assert hub_after_offline["kpis"]["available_drivers"] == 1
        assert hub_after_offline["kpis"]["offline_drivers"] == 1

        # 3. Simulate next calendar day rollover -> yesterday's link clears with zero leftover mention
        row_t1 = db.query(Tanker).filter(Tanker.id == t1["id"]).first()
        row_t1.driver_assigned_date = date.today() - timedelta(days=1)
        db.commit()

        hub_next_day = get_my_operator_hub(db=db, current_user=u_op)
        t1_next = next(t for t in hub_next_day["tankers"] if t["id"] == t1["id"])
        assert t1_next["assigned_driver_id"] is None
        assert t1_next["driver_name"] is None
        assert t1_next["is_driver_locked_today"] is False

        # Now d1 can be freshly assigned to t2 for the new day
        reassigned = update_tanker(t2["id"], {"assigned_driver_id": 1}, db=db, current_user=u_op)
        assert reassigned["assigned_driver_id"] == 1
        assert reassigned["is_driver_locked_today"] is True
    finally:
        db.close()
