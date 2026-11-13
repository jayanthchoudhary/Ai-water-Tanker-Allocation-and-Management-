from sqlalchemy import Column, Integer, String, Enum, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime
from core.database import Base

class User(Base):
    __tablename__ = "users"

    id            = Column(Integer, primary_key=True, autoincrement=True)
    name          = Column(String(120), nullable=False)
    email         = Column(String(191), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role          = Column(String(50), nullable=False)
    phone         = Column(String(20), nullable=True)
    status        = Column(Enum("active", "inactive", "suspended"), default="active")
    created_at    = Column(DateTime, default=datetime.utcnow)
    updated_at    = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    customer = relationship("Customer", back_populates="user", uselist=False)
    driver   = relationship("Driver",   back_populates="user", uselist=False)
    operator = relationship("Operator", back_populates="user", uselist=False)

    @property
    def zone(self):
        if self.operator:
            return self.operator.zone
        if self.driver:
            return self.driver.zone
        return None

    @property
    def operator_id(self):
        if self.operator:
            return self.operator.id
        return None
