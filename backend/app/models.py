"""SQLAlchemy models — SPEC §3."""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class TimestampMixin:
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class Project(TimestampMixin, Base):
    __tablename__ = "projects"
    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(20), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    color: Mapped[str] = mapped_column(String(20), default="#2DD4BF")
    start_date: Mapped[date] = mapped_column(Date)
    target_end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="planning")

    tasks: Mapped[list["Task"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", passive_deletes=True
    )


class Person(TimestampMixin, Base):
    __tablename__ = "people"
    employee_no: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    role_title: Mapped[str] = mapped_column(String(200), default="")
    color: Mapped[str] = mapped_column(String(20), default="#60A5FA")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    daily_hours: Mapped[float] = mapped_column(Float, default=8.0)

    @property
    def avatar_initials(self) -> str:
        parts = [p for p in (self.name or "").replace("-", " ").split() if p]
        if not parts:
            return "?"
        if len(parts) == 1:
            return parts[0][:2].upper()
        return (parts[0][0] + parts[-1][0]).upper()


class CalendarGroup(TimestampMixin, Base):
    __tablename__ = "calendar_groups"
    name: Mapped[str] = mapped_column(String(200))
    color: Mapped[str] = mapped_column(String(20), default="#A78BFA")
    description: Mapped[str] = mapped_column(Text, default="")
    weekly_off: Mapped[Any] = mapped_column(JSON, default=lambda: [5, 6])


class PersonGroup(TimestampMixin, Base):
    __tablename__ = "person_groups"
    __table_args__ = (UniqueConstraint("person_id", "group_id"),)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"))
    group_id: Mapped[int] = mapped_column(ForeignKey("calendar_groups.id", ondelete="CASCADE"))


class Holiday(TimestampMixin, Base):
    __tablename__ = "holidays"
    date: Mapped[date] = mapped_column(Date)
    name: Mapped[str] = mapped_column(String(200))
    group_id: Mapped[int] = mapped_column(ForeignKey("calendar_groups.id", ondelete="CASCADE"))


class LeaveType(TimestampMixin, Base):
    __tablename__ = "leave_types"
    name: Mapped[str] = mapped_column(String(100))
    color: Mapped[str] = mapped_column(String(20), default="#F59E0B")
    annual_quota_days: Mapped[float] = mapped_column(Float, default=0)
    paid: Mapped[bool] = mapped_column(Boolean, default=True)


class LeaveQuota(TimestampMixin, Base):
    __tablename__ = "leave_quotas"
    __table_args__ = (UniqueConstraint("person_id", "leave_type_id", "year"),)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"))
    leave_type_id: Mapped[int] = mapped_column(ForeignKey("leave_types.id", ondelete="CASCADE"))
    year: Mapped[int] = mapped_column(Integer)
    quota_days: Mapped[float] = mapped_column(Float)


class Leave(TimestampMixin, Base):
    __tablename__ = "leaves"
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"))
    leave_type_id: Mapped[int] = mapped_column(ForeignKey("leave_types.id", ondelete="CASCADE"))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    half_day: Mapped[str] = mapped_column(String(10), default="none")
    note: Mapped[str] = mapped_column(Text, default="")


class Loan(TimestampMixin, Base):
    __tablename__ = "loans"
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    allocation_pct: Mapped[float] = mapped_column(Float, default=100)
    destination_project_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    destination_label: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    reason: Mapped[str] = mapped_column(Text, default="")


class Task(TimestampMixin, Base):
    __tablename__ = "tasks"
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    parent_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("tasks.id", ondelete="CASCADE"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    assignee_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("people.id", ondelete="SET NULL"), nullable=True
    )
    allocation_pct: Mapped[float] = mapped_column(Float, default=100)
    duration_days: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pinned_start: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    pinned_end: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    weight: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    is_milestone: Mapped[bool] = mapped_column(Boolean, default=False)
    sequential_children: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="not_started")
    priority: Mapped[str] = mapped_column(String(20), default="med")
    color: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)

    # computed & cached by the scheduler
    computed_start: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    computed_end: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_critical: Mapped[bool] = mapped_column(Boolean, default=False)
    slack_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    conflict: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    project: Mapped[Project] = relationship(back_populates="tasks")


class Dependency(TimestampMixin, Base):
    __tablename__ = "dependencies"
    __table_args__ = (UniqueConstraint("predecessor_id", "successor_id"),)
    predecessor_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    successor_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(2), default="FS")
    lag_days: Mapped[int] = mapped_column(Integer, default=0)


class ProgressLog(TimestampMixin, Base):
    __tablename__ = "progress_logs"
    __table_args__ = (UniqueConstraint("task_id", "week_start"),)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    week_start: Mapped[date] = mapped_column(Date)
    percent_complete: Mapped[float] = mapped_column(Float, default=0)
    delta_entered: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    logged_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Setting(TimestampMixin, Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(100), unique=True)
    value: Mapped[Any] = mapped_column(JSON, nullable=True)


class AdminCredential(TimestampMixin, Base):
    __tablename__ = "admin_credentials"
    password_hash: Mapped[str] = mapped_column(String(200))
