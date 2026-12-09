from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import date, datetime, timedelta
from core.database import get_db
from core.config import settings
from core.security import verify_password, hash_password, create_access_token
from core.deps import get_current_user, require_admin
from models.user import User
from models.models import Customer, Driver, Operator

router = APIRouter()

# ── Schemas ────────────────────────────────────────────────────────────────
class LoginRequest(BaseModel):
    email: str
    password: str
    role: str

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    role: str  # "customer", "driver", "admin", "operator"
    phone: Optional[str] = None
    # Security key required only when registering as an Admin
    admin_secret_key: Optional[str] = None
    # Operator profile fields
    zone: Optional[str] = None
    coverage_areas: Optional[str] = None
    hub_address: Optional[str] = None
    operating_radius_km: Optional[float] = 15.0
    # Driver profile fields
    license_number: Optional[str] = None
    experience_years: Optional[int] = 1
    license_expiry: Optional[date] = None
    # Customer profile fields
    address: Optional[str] = None

class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    phone: Optional[str] = None
    status: str
    zone: Optional[str] = None
    operator_id: Optional[int] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class LoginResponse(BaseModel):
    user: UserOut
    token: str


# ── Routes ─────────────────────────────────────────────────────────────────
@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email_normalized = payload.email.strip().lower()
    role_normalized  = payload.role.strip().lower()

    # First check if the email exists at all (regardless of role/status)
    any_user = db.query(User).filter(User.email == email_normalized).first()
    if not any_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No account found with this email address. Please sign up first."
        )

    # Check if the role matches
    if any_user.role != role_normalized:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"This account is registered as '{any_user.role}'. Please select the correct role."
        )

    # Check if the account is active
    if any_user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended or is inactive. Please contact support."
        )

    if not verify_password(payload.password, any_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Please try again."
        )

    if any_user.role == "driver":
        drv = db.query(Driver).filter(Driver.user_id == any_user.id).first()
        if drv:
            drv.last_seen_at = datetime.utcnow()
            db.commit()

    token = create_access_token({"sub": any_user.id, "role": any_user.role})
    return LoginResponse(user=UserOut.model_validate(any_user), token=token)


@router.post("/register", response_model=LoginResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    role = payload.role.strip().lower()
    if role not in ["customer", "driver", "admin", "operator"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid account role selected. Must be 'customer', 'driver', 'admin', or 'operator'."
        )

    # 1. Admin Security Key Verification
    if role == "admin":
        if not payload.admin_secret_key or payload.admin_secret_key.strip() != settings.ADMIN_SECRET_KEY:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid Admin Secret Key. You do not have authorization to create an Administrator account."
            )

    # 2. Check if email already exists
    normalized_email = payload.email.strip().lower()
    existing_user = db.query(User).filter(User.email == normalized_email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists. Please sign in instead."
        )

    # 3. Role specific requirements
    if role == "driver":
        if not payload.license_number or not payload.license_number.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Driver license number is required for driver registration."
            )
        norm_license = payload.license_number.strip().upper()
        existing_driver = db.query(Driver).filter(Driver.license_number == norm_license).first()
        if existing_driver:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A driver with this commercial license number is already registered."
            )
        if not payload.zone or not payload.zone.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please select the Bangalore operating zone you want to work for."
            )

    # 4. Create User entity with hashed password
    new_user = User(
        name=payload.name.strip(),
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role=role,
        phone=payload.phone.strip() if payload.phone else None,
        status="active",
    )
    db.add(new_user)
    db.flush()

    # 5. Create linked role profile
    if role == "customer":
        customer_profile = Customer(
            user_id=new_user.id,
            address=payload.address.strip() if payload.address else None,
            total_orders=0,
            loyalty_points=0,
        )
        db.add(customer_profile)
    elif role == "driver":
        expiry = payload.license_expiry or (date.today() + timedelta(days=365 * 5))
        driver_zone = payload.zone.strip()
        matched_op = db.query(Operator).filter(Operator.zone == driver_zone).first()

        driver_profile = Driver(
            user_id=new_user.id,
            license_number=payload.license_number.strip().upper(),
            license_expiry=expiry,
            experience_years=payload.experience_years or 1,
            zone=driver_zone,
            assigned_operator_id=matched_op.id if matched_op else None,
            availability_status="available",
            is_online=False,
            last_seen_at=None,
            rating=5.00,
            total_deliveries=0,
        )
        db.add(driver_profile)
    elif role == "operator":
        op_zone = payload.zone.strip() if payload.zone else "Electronic City"
        operator_profile = Operator(
            user_id=new_user.id,
            zone=op_zone,
            city="Bangalore",
            coverage_areas=payload.coverage_areas.strip() if payload.coverage_areas else None,
            hub_address=payload.hub_address.strip() if payload.hub_address else f"{op_zone} Regional Hub",
            contact_phone=payload.phone.strip() if payload.phone else None,
            operating_radius_km=payload.operating_radius_km or 15.0,
            status="active",
        )
        db.add(operator_profile)
        db.flush()
        # Bind any existing unassigned drivers/tankers in this zone to the new hub operator
        db.query(Driver).filter(Driver.assigned_operator_id == None, Driver.zone == op_zone).update(
            {Driver.assigned_operator_id: operator_profile.id}, synchronize_session=False
        )

    db.commit()
    db.refresh(new_user)

    # 6. Auto-login on successful registration
    token = create_access_token({"sub": new_user.id, "role": new_user.role})
    return LoginResponse(user=UserOut.model_validate(new_user), token=token)


@router.get("/profile", response_model=UserOut)
def get_profile(current_user: User = Depends(get_current_user)):
    return current_user


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    zone: Optional[str] = None
    address: Optional[str] = None


@router.put("/profile", response_model=UserOut)
def update_profile(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.name and payload.name.strip():
        current_user.name = payload.name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() if payload.phone else None

    # Role specific profile updates
    if current_user.role == "driver" and payload.zone and payload.zone.strip():
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not driver:
            driver = Driver(
                user_id=current_user.id,
                license_number=f"DL-{current_user.id:04d}",
                experience_years=2,
                availability_status="available",
                rating=5.00,
                total_deliveries=0,
            )
            db.add(driver)
            db.flush()

        new_zone = payload.zone.strip()
        driver.zone = new_zone
        matched_op = db.query(Operator).filter(Operator.zone == new_zone).first()
        driver.assigned_operator_id = matched_op.id if matched_op else None

    elif current_user.role == "operator" and payload.zone and payload.zone.strip():
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if op:
            op.zone = payload.zone.strip()

    elif current_user.role == "customer" and payload.address is not None:
        cust = db.query(Customer).filter(Customer.user_id == current_user.id).first()
        if cust:
            cust.address = payload.address.strip() if payload.address else None

    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/users", response_model=List[UserOut])
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Admin-only list of real registered users from database."""
    return db.query(User).order_by(User.created_at.desc()).all()


@router.post("/logout")
def logout():
    """Preserve driver Online state across logout until driver explicitly clicks Offline."""
    return {"message": "Logged out successfully"}
