"""
Daily Tanker-Driver Assignment Exclusivity & Driver Online Presence Rules.

Enforces:
1. One driver can only hold ONE tanker at a time (strict 1-to-1).
2. Once a driver is assigned to a tanker today, both driver and tanker stay locked
   for the entire calendar day (cannot change tanker during the same day).
3. When the day rolls over (driver_assigned_date < today), expired locks are cleared
   automatically so yesterday's driver-to-tanker links disappear and drivers can be
   freshly assigned to any tanker.
4. Only drivers who are currently online (logged in / active heartbeat) are visible
   and eligible as available to Operators and automated dispatch.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from sqlalchemy.orm import Session

from models.models import Driver, Tanker


def is_driver_online(driver: Optional[Driver], now: Optional[datetime] = None) -> bool:
    """Return True whenever the driver toggled Online and remains Online until explicitly clicking Offline."""
    return bool(driver and driver.is_online)


def release_expired_daily_tanker_locks(db: Session, today: Optional[date] = None) -> int:
    """
    Clear driver-to-tanker assignments from previous days once a new day begins,
    unless the tanker is currently mid-trip ('in_transit').
    """
    current_day = today or date.today()
    expired = (
        db.query(Tanker)
        .filter(
            Tanker.assigned_driver_id.isnot(None),
            Tanker.driver_assigned_date.isnot(None),
            Tanker.driver_assigned_date < current_day,
            Tanker.status != "in_transit",
        )
        .all()
    )
    if not expired:
        return 0
    for t in expired:
        t.assigned_driver_id = None
        t.driver_assigned_date = None
    db.flush()
    return len(expired)


def is_tanker_locked_today(tanker: Optional[Tanker], today: Optional[date] = None) -> bool:
    """Return True if this tanker has an active driver lock for today."""
    if not tanker or tanker.assigned_driver_id is None:
        return False
    current_day = today or date.today()
    return tanker.driver_assigned_date == current_day


def get_driver_tanker_today(
    driver_id: int,
    db: Session,
    exclude_tanker_id: Optional[int] = None,
    today: Optional[date] = None,
) -> Optional[Tanker]:
    """Return any tanker already assigned to this driver for today (or active un-dated link)."""
    release_expired_daily_tanker_locks(db, today=today)
    q = db.query(Tanker).filter(Tanker.assigned_driver_id == driver_id)
    if exclude_tanker_id is not None:
        q = q.filter(Tanker.id != exclude_tanker_id)
    return q.first()


def assign_driver_to_tanker_for_today(
    tanker: Tanker,
    new_driver: Optional[Driver],
    db: Session,
    today: Optional[date] = None,
    enforce_online: bool = True,
) -> None:
    """
    Validate and commit a 1-to-1 full-day assignment between a tanker and an online driver.
    Raises ValueError with a user-facing message if any constraint is violated.
    """
    current_day = today or date.today()
    release_expired_daily_tanker_locks(db, today=current_day)

    new_driver_id = new_driver.id if new_driver else None

    # Same assignment already active -> ensure today's lock date is stamped and return
    if tanker.assigned_driver_id == new_driver_id:
        if new_driver_id is not None and tanker.driver_assigned_date is None:
            tanker.driver_assigned_date = current_day
        return

    # Whole-day lock: once assigned for today, cannot swap or clear until tomorrow
    if is_tanker_locked_today(tanker, today=current_day):
        curr_name = tanker.assigned_driver.user.name if (tanker.assigned_driver and tanker.assigned_driver.user) else f"Driver #{tanker.assigned_driver_id}"
        raise ValueError(
            f"Tanker {tanker.vehicle_number} is locked to {curr_name} for all of today ({current_day}) and cannot be changed until tomorrow."
        )

    if new_driver is None:
        tanker.assigned_driver_id = None
        tanker.driver_assigned_date = None
        return

    driver_name = new_driver.user.name if new_driver.user else f"Driver #{new_driver.id}"

    if enforce_online and not is_driver_online(new_driver):
        raise ValueError(
            f"Driver {driver_name} is currently offline. Operators can only assign drivers who are online."
        )

    existing_tanker = get_driver_tanker_today(
        new_driver.id,
        db,
        exclude_tanker_id=tanker.id,
        today=current_day,
    )
    if existing_tanker:
        raise ValueError(
            f"Driver {driver_name} is already assigned to tanker {existing_tanker.vehicle_number} for today and cannot change or operate a second tanker."
        )

    tanker.assigned_driver_id = new_driver.id
    tanker.driver_assigned_date = current_day
