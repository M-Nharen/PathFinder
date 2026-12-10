"""Pydantic v2 request/response models — SPEC §5 (snake_case JSON)."""
from __future__ import annotations

from datetime import date as Date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ProjectStatus = Literal["planning", "active", "on_hold", "done", "archived"]
TaskStatus = Literal["not_started", "in_progress", "blocked", "done"]
Priority = Literal["low", "med", "high", "critical"]
DepType = Literal["FS", "SS"]
HalfDay = Literal["none", "first", "second"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


_BLANK_IF_NULL = ("description", "role_title", "reason", "note")


class In(BaseModel):
    """Request body base: JSON null for a free-text field stored as NOT NULL means "empty"."""

    @model_validator(mode="before")
    @classmethod
    def _null_text_to_blank(cls, data: Any) -> Any:
        if isinstance(data, dict) and any(data.get(k, "") is None for k in _BLANK_IF_NULL):
            data = {**data, **{k: "" for k in _BLANK_IF_NULL if k in data and data[k] is None}}
        return data


class Timestamps(ORM):
    id: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# ------------------------------------------------------------------ auth
class LoginIn(BaseModel):
    password: str
    remember: bool = False


class MeOut(BaseModel):
    is_admin: bool


class ChangePasswordIn(BaseModel):
    old: str
    new: str = Field(min_length=4)


# --------------------------------------------------------------- projects
class ProjectBase(In):
    name: str = Field(min_length=1, max_length=200)
    code: str = Field(default="", max_length=20)
    description: str = ""
    color: str = "#2DD4BF"
    start_date: Optional[Date] = None
    target_end_date: Optional[Date] = None
    status: ProjectStatus = "planning"


class ProjectCreate(ProjectBase):
    pass


class ProjectUpdate(In):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    code: Optional[str] = Field(default=None, max_length=20)
    description: Optional[str] = None
    color: Optional[str] = None
    start_date: Optional[Date] = None
    target_end_date: Optional[Date] = None
    status: Optional[ProjectStatus] = None


class NextMilestone(BaseModel):
    id: int
    name: str
    date: Optional[Date] = None


class ProjectOut(Timestamps):
    name: str
    code: str
    description: str
    color: str
    start_date: Date
    target_end_date: Optional[Date] = None
    status: str
    # computed
    computed_start: Optional[Date] = None
    computed_end: Optional[Date] = None
    percent: float = 0
    planned_percent: float = 0
    variance: float = 0
    health: str = "on_track"
    task_count: int = 0
    leaf_count: int = 0
    done_count: int = 0
    conflict_count: int = 0
    people_ids: list[int] = []
    next_milestone: Optional[NextMilestone] = None


# ------------------------------------------------------------------ tasks
class TaskCreate(In):
    project_id: int
    parent_id: Optional[int] = None
    name: str = Field(min_length=1, max_length=300)
    description: str = ""
    sort_order: Optional[int] = None
    assignee_id: Optional[int] = None
    allocation_pct: float = Field(default=100, gt=0, le=100)
    duration_days: Optional[float] = Field(default=None, ge=0)
    pinned_start: Optional[Date] = None
    pinned_end: Optional[Date] = None
    weight: Optional[float] = Field(default=None, ge=0)
    is_milestone: bool = False
    sequential_children: bool = False
    status: TaskStatus = "not_started"
    priority: Priority = "med"
    color: Optional[str] = None


class TaskUpdate(In):
    name: Optional[str] = Field(default=None, min_length=1, max_length=300)
    description: Optional[str] = None
    assignee_id: Optional[int] = None
    allocation_pct: Optional[float] = Field(default=None, gt=0, le=100)
    duration_days: Optional[float] = Field(default=None, ge=0)
    pinned_start: Optional[Date] = None
    pinned_end: Optional[Date] = None
    weight: Optional[float] = Field(default=None, ge=0)
    is_milestone: Optional[bool] = None
    sequential_children: Optional[bool] = None
    status: Optional[TaskStatus] = None
    priority: Optional[Priority] = None
    color: Optional[str] = None
    sort_order: Optional[int] = None


class TaskMove(BaseModel):
    parent_id: Optional[int] = None
    sort_order: int = Field(default=0, ge=0)


class TaskOut(Timestamps):
    project_id: int
    parent_id: Optional[int] = None
    name: str
    description: str = ""
    sort_order: int = 0
    assignee_id: Optional[int] = None
    allocation_pct: float = 100
    duration_days: Optional[float] = None
    pinned_start: Optional[Date] = None
    pinned_end: Optional[Date] = None
    weight: Optional[float] = None
    is_milestone: bool = False
    sequential_children: bool = False
    status: str = "not_started"
    priority: str = "med"
    color: Optional[str] = None
    computed_start: Optional[Date] = None
    computed_end: Optional[Date] = None
    is_critical: bool = False
    slack_days: Optional[int] = None
    conflict: Optional[str] = None
    # derived
    depth: int = 0
    wbs: str = ""
    has_children: bool = False
    effective_assignee_id: Optional[int] = None
    percent: float = 0
    planned_percent: float = 0
    effective_weight: float = 0


# ----------------------------------------------------------- dependencies
class DependencyCreate(BaseModel):
    predecessor_id: int
    successor_id: int
    type: DepType = "FS"
    lag_days: int = 0


class DependencyOut(Timestamps):
    predecessor_id: int
    successor_id: int
    type: str
    lag_days: int


class GanttRange(BaseModel):
    start: Optional[Date] = None
    end: Optional[Date] = None


class HolidayOut(Timestamps):
    date: Date
    name: str
    group_id: int


class GanttOut(BaseModel):
    tasks: list[TaskOut]
    dependencies: list[DependencyOut]
    range: GanttRange
    critical_ids: list[int]
    holidays: list[HolidayOut] = []


# ------------------------------------------------------------------ people
class PersonCreate(In):
    employee_no: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=200)
    email: Optional[str] = None
    role_title: str = ""
    color: str = "#60A5FA"
    active: bool = True
    daily_hours: float = Field(default=8, gt=0, le=24)
    group_ids: Optional[list[int]] = None


class PersonUpdate(In):
    employee_no: Optional[str] = Field(default=None, min_length=1, max_length=50)
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    email: Optional[str] = None
    role_title: Optional[str] = None
    color: Optional[str] = None
    active: Optional[bool] = None
    daily_hours: Optional[float] = Field(default=None, gt=0, le=24)
    group_ids: Optional[list[int]] = None


class PersonOut(Timestamps):
    employee_no: str
    name: str
    email: Optional[str] = None
    role_title: str = ""
    color: str
    avatar_initials: str
    active: bool
    daily_hours: float
    group_ids: list[int] = []


class DayTask(BaseModel):
    task_id: int
    project_id: int
    name: str
    allocation: float


class DayLeave(BaseModel):
    id: int
    leave_type_id: int
    half_day: str


class DayLoan(BaseModel):
    id: int
    allocation_pct: float
    destination_project_id: Optional[int] = None
    destination_label: Optional[str] = None


class ScheduleDay(BaseModel):
    date: Date
    capacity: float
    load: float
    overloaded: bool = False
    weekly_off: bool = False
    tasks: list[DayTask] = []
    leave: Optional[DayLeave] = None
    holiday: Optional[str] = None
    loans: list[DayLoan] = []


class PersonScheduleOut(BaseModel):
    person_id: int
    days: list[ScheduleDay]


class SummaryTask(BaseModel):
    task_id: int
    project_id: int
    project_name: str
    name: str
    start: Optional[Date] = None
    end: Optional[Date] = None
    percent: float = 0
    status: str
    allocation_pct: float = 100


class LeaveBalanceRow(BaseModel):
    person_id: int
    leave_type_id: int
    leave_type_name: str
    year: int
    quota: float
    used: float
    remaining: float


class LoanOut(Timestamps):
    person_id: int
    start_date: Date
    end_date: Date
    allocation_pct: float
    destination_project_id: Optional[int] = None
    destination_label: Optional[str] = None
    reason: str = ""


class PersonSummaryOut(BaseModel):
    person: PersonOut
    active_tasks: list[SummaryTask]
    upcoming: list[SummaryTask]
    overdue: list[SummaryTask]
    leave_balance: list[LeaveBalanceRow]
    loans: list[LoanOut]


class WorkloadCell(BaseModel):
    capacity: float
    load: float


class WorkloadRow(BaseModel):
    person_id: int
    name: str
    days: dict[str, WorkloadCell]


class WorkloadOut(BaseModel):
    start: Date
    end: Date
    dates: list[Date]
    people: list[WorkloadRow]


# ------------------------------------------------------------------ groups
class GroupCreate(In):
    name: str = Field(min_length=1, max_length=200)
    color: str = "#A78BFA"
    description: str = ""
    weekly_off: list[int] = Field(default_factory=lambda: [5, 6])

    @field_validator("weekly_off")
    @classmethod
    def _days(cls, v: list[int]) -> list[int]:
        if any(x < 0 or x > 6 for x in v):
            raise ValueError("weekly_off values must be 0..6 (Mon=0)")
        return sorted(set(v))


class GroupUpdate(In):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    color: Optional[str] = None
    description: Optional[str] = None
    weekly_off: Optional[list[int]] = None

    @field_validator("weekly_off")
    @classmethod
    def _days(cls, v: Optional[list[int]]) -> Optional[list[int]]:
        if v is not None and any(x < 0 or x > 6 for x in v):
            raise ValueError("weekly_off values must be 0..6 (Mon=0)")
        return sorted(set(v)) if v is not None else v


class GroupOut(Timestamps):
    name: str
    color: str
    description: str
    weekly_off: list[int]
    member_ids: list[int] = []


class GroupMembersIn(BaseModel):
    person_ids: list[int]


class HolidayCreate(BaseModel):
    date: Date
    name: str = Field(min_length=1, max_length=200)
    group_id: int


class HolidayImportOut(BaseModel):
    created: int
    skipped: int
    holidays: list[HolidayOut]


# ------------------------------------------------------------------- leave
class LeaveTypeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    color: str = "#F59E0B"
    annual_quota_days: float = Field(default=0, ge=0)
    paid: bool = True


class LeaveTypeUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    color: Optional[str] = None
    annual_quota_days: Optional[float] = Field(default=None, ge=0)
    paid: Optional[bool] = None


class LeaveTypeOut(Timestamps):
    name: str
    color: str
    annual_quota_days: float
    paid: bool


class LeaveCreate(In):
    person_id: int
    leave_type_id: int
    start_date: Date
    end_date: Date
    half_day: HalfDay = "none"
    note: str = ""

    @model_validator(mode="after")
    def _check(self) -> "LeaveCreate":
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        if self.half_day != "none" and self.start_date != self.end_date:
            raise ValueError("half_day is only valid when start_date == end_date")
        return self


class LeaveUpdate(In):
    person_id: Optional[int] = None
    leave_type_id: Optional[int] = None
    start_date: Optional[Date] = None
    end_date: Optional[Date] = None
    half_day: Optional[HalfDay] = None
    note: Optional[str] = None


class LeaveOut(Timestamps):
    person_id: int
    leave_type_id: int
    start_date: Date
    end_date: Date
    half_day: str
    note: str = ""
    days: float = 0


class LeaveQuotaIn(BaseModel):
    person_id: int
    leave_type_id: int
    year: int
    quota_days: float = Field(ge=0)


class LeaveQuotaOut(Timestamps):
    person_id: int
    leave_type_id: int
    year: int
    quota_days: float


# ------------------------------------------------------------------- loans
class LoanCreate(In):
    person_id: int
    start_date: Date
    end_date: Date
    allocation_pct: float = Field(default=100, ge=1, le=100)
    destination_project_id: Optional[int] = None
    destination_label: Optional[str] = None
    reason: str = ""

    @model_validator(mode="after")
    def _check(self) -> "LoanCreate":
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        if self.destination_project_id is None and not (self.destination_label or "").strip():
            raise ValueError("Provide destination_project_id or destination_label")
        return self


class LoanUpdate(In):
    person_id: Optional[int] = None
    start_date: Optional[Date] = None
    end_date: Optional[Date] = None
    allocation_pct: Optional[float] = Field(default=None, ge=1, le=100)
    destination_project_id: Optional[int] = None
    destination_label: Optional[str] = None
    reason: Optional[str] = None


# ---------------------------------------------------------------- progress
class ProgressEntry(In):
    task_id: int
    week_start: Date
    percent_complete: Optional[float] = Field(default=None, ge=0, le=100)
    delta: Optional[float] = Field(default=None, ge=-100, le=100)
    note: Optional[str] = None

    @model_validator(mode="after")
    def _one(self) -> "ProgressEntry":
        if self.percent_complete is None and self.delta is None:
            raise ValueError("Provide percent_complete or delta")
        return self


class ProgressLogOut(Timestamps):
    task_id: int
    week_start: Date
    percent_complete: float
    delta_entered: Optional[float] = None
    note: str = ""
    logged_at: Optional[datetime] = None


class ProgressWeekRow(BaseModel):
    task_id: int
    project_id: int
    project_name: str
    project_code: str
    project_color: str
    name: str
    path: list[str]
    effective_assignee_id: Optional[int] = None
    computed_start: Optional[Date] = None
    computed_end: Optional[Date] = None
    status: str
    is_milestone: bool = False
    percent: float
    previous_percent: float
    planned_percent: float
    this_week: Optional[ProgressLogOut] = None
    last_log: Optional[ProgressLogOut] = None


class ProgressWeekOut(BaseModel):
    week_start: Date
    week_end: Date
    tasks: list[ProgressWeekRow]


class ProgressBatchOut(BaseModel):
    logs: list[ProgressLogOut]
    tasks: list[TaskOut]


# --------------------------------------------------------------- settings
class SettingsOut(BaseModel):
    model_config = ConfigDict(extra="allow")


SettingsIn = dict[str, Any]
