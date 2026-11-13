from datetime import datetime, date
from sqlalchemy.orm import Session
from core.database import Base, engine, SessionLocal
from core.security import hash_password
from models.user import User
from models.models import Location, Customer, Driver, Tanker, Order, DemandPrediction, OrderStatusHistory

def seed_initial_data(db: Session):
    """Populates essential infrastructure records (locations and tankers) if empty."""
    # 1. Locations
    if db.query(Location).count() == 0:
        locations = [
            Location(id=1, address="Water Board Depot, Anna Salai", area="Anna Salai", city="Chennai", latitude=13.0758, longitude=80.2701, pincode="600002", landmark="Near Spencers"),
            Location(id=2, address="12, Gandhi Nagar, T. Nagar", area="T. Nagar", city="Chennai", latitude=13.0399, longitude=80.2336, pincode="600017", landmark="Near Pondy Bazaar"),
            Location(id=3, address="45, Velachery Main Road", area="Velachery", city="Chennai", latitude=12.9789, longitude=80.2202, pincode="600042", landmark="Near Velachery MRTS"),
            Location(id=4, address="78, Porur Link Road", area="Porur", city="Chennai", latitude=13.0364, longitude=80.1578, pincode="600116", landmark="Near Porur Junction"),
            Location(id=5, address="23, ECR, Sholinganallur", area="Sholinganallur", city="Chennai", latitude=12.8990, longitude=80.2280, pincode="600119", landmark="Near Toll Plaza"),
            Location(id=6, address="Driver Depot, Tambaram", area="Tambaram", city="Chennai", latitude=12.9227, longitude=80.1274, pincode="600045", landmark="Tambaram Bus Stand"),
        ]
        db.add_all(locations)
        db.flush()

    # 2. Tankers Fleet (unassigned, available for any driver)
    if db.query(Tanker).count() == 0:
        tankers = [
            Tanker(id=1, vehicle_number="TN09AB1234", capacity_litres=10000, current_location_id=1, current_latitude=13.0758, current_longitude=80.2701, status="available", assigned_driver_id=None, manufacture_year=2019, fuel_type="diesel"),
            Tanker(id=2, vehicle_number="TN09CD5678", capacity_litres=8000, current_location_id=1, current_latitude=13.0758, current_longitude=80.2701, status="available", assigned_driver_id=None, manufacture_year=2021, fuel_type="diesel"),
            Tanker(id=3, vehicle_number="TN09EF9012", capacity_litres=12000, current_location_id=6, current_latitude=12.9227, current_longitude=80.1274, status="available", assigned_driver_id=None, manufacture_year=2022, fuel_type="cng"),
        ]
        db.add_all(tankers)
        db.flush()

    # 3. AI Demand Predictions baseline
    if db.query(DemandPrediction).count() == 0:
        predictions = [
            DemandPrediction(location_id=1, area="Anna Salai", city="Chennai", prediction_date=date.today(), predicted_demand_L=45000, actual_demand_L=42000, model_name="RandomForestRegressor", model_version="v1.0", confidence_score=0.92),
            DemandPrediction(location_id=2, area="T. Nagar", city="Chennai", prediction_date=date.today(), predicted_demand_L=65000, actual_demand_L=61000, model_name="RandomForestRegressor", model_version="v1.0", confidence_score=0.88),
            DemandPrediction(location_id=3, area="Velachery", city="Chennai", prediction_date=date.today(), predicted_demand_L=80000, actual_demand_L=None, model_name="RandomForestRegressor", model_version="v1.0", confidence_score=0.85),
            DemandPrediction(location_id=4, area="Porur", city="Chennai", prediction_date=date.today(), predicted_demand_L=50000, actual_demand_L=None, model_name="RandomForestRegressor", model_version="v1.0", confidence_score=0.90),
        ]
        db.add_all(predictions)

    db.commit()
    print("[DB Init] Initial seed data created successfully!")


def init_db():
    """Initializes tables and seeds default data permanently."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

