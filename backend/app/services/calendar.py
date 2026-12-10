"""Working-day and capacity resolution per person — SPEC §4.

``capacity(p, d)``:
  * 0 if d is a weekly-off of ANY of p's groups (union), a holiday of ANY of p's
    groups, or p is on full-day leave;
  * 0.5 on a half-day leave;
  * else 1.0;
  * then multiplied by ``1 - sum(active loan pct)/100`` (floored at 0).

People without groups get Sat/Sun off. ``person_id=None`` (unassigned) uses the
default calendar: Sat/Sun off, no holidays, no leave, no loans.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m

DEFAULT_WEEKLY_OFF = frozenset({5, 6})
MAX_SEARCH_DAYS = 3660  # ~10 years safety net for "find next working day" loops


class NoCapacityError(Exception):
    """Raised when no working day can be found within the search horizon."""


@dataclass
class _LeaveSpan:
    start: date
    end: date
    half_day: str
    leave_id: int
    leave_type_id: int


@dataclass
class _LoanSpan:
    start: date
    end: date
    pct: float
    loan_id: int


class Calendar:
    """In-memory snapshot of all calendar data; cheap per-day lookups."""

    def __init__(
        self,
        *,
        person_groups: dict[int, list[int]] | None = None,
        group_weekly_off: dict[int, Iterable[int]] | None = None,
        group_holidays: dict[int, dict[date, str]] | None = None,
        leaves: dict[int, list[_LeaveSpan]] | None = None,
        loans: dict[int, list[_LoanSpan]] | None = None,
        default_weekly_off: Iterable[int] | None = None,
    ) -> None:
        self.default_weekly_off = frozenset(default_weekly_off) if default_weekly_off is not None else DEFAULT_WEEKLY_OFF
        self.person_groups = person_groups or {}
        self.group_weekly_off = {g: frozenset(v or []) for g, v in (group_weekly_off or {}).items()}
        self.group_holidays = group_holidays or {}
        self.leaves = leaves or {}
        self.loans = loans or {}
        self._cap_cache: dict[tuple[Optional[int], date], float] = {}
        self._base_cache: dict[tuple[Optional[int], date], float] = {}

    # ------------------------------------------------------------------ loading
    @classmethod
    def load(cls, db: Session) -> "Calendar":
        person_groups: dict[int, list[int]] = defaultdict(list)
        for pg in db.scalars(select(m.PersonGroup)):
            person_groups[pg.person_id].append(pg.group_id)
        group_weekly_off = {g.id: list(g.weekly_off or []) for g in db.scalars(select(m.CalendarGroup))}
        group_holidays: dict[int, dict[date, str]] = defaultdict(dict)
        for h in db.scalars(select(m.Holiday)):
            group_holidays[h.group_id][h.date] = h.name
        leaves: dict[int, list[_LeaveSpan]] = defaultdict(list)
        for lv in db.scalars(select(m.Leave)):
            leaves[lv.person_id].append(
                _LeaveSpan(lv.start_date, lv.end_date, lv.half_day or "none", lv.id, lv.leave_type_id)
            )
        loans: dict[int, list[_LoanSpan]] = defaultdict(list)
        for ln in db.scalars(select(m.Loan)):
            loans[ln.person_id].append(_LoanSpan(ln.start_date, ln.end_date, float(ln.allocation_pct or 0), ln.id))
        default_off = None
        row = db.scalars(select(m.Setting).where(m.Setting.key == "default_weekly_off")).first()
        if row is not None and isinstance(row.value, list) and all(isinstance(x, int) and 0 <= x <= 6 for x in row.value):
            default_off = row.value
        return cls(
            default_weekly_off=default_off,
            person_groups=dict(person_groups),
            group_weekly_off=group_weekly_off,
            group_holidays=dict(group_holidays),
            leaves=dict(leaves),
            loans=dict(loans),
        )

    # ------------------------------------------------------------- primitives
    def groups_of(self, person_id: Optional[int]) -> list[int]:
        if person_id is None:
            return []
        return self.person_groups.get(person_id, [])

    def weekly_off(self, person_id: Optional[int]) -> frozenset[int]:
        groups = self.groups_of(person_id)
        if not groups:
            return self.default_weekly_off
        out: set[int] = set()
        for g in groups:
            out |= self.group_weekly_off.get(g, self.default_weekly_off)
        return frozenset(out)

    def is_weekly_off(self, person_id: Optional[int], d: date) -> bool:
        return d.weekday() in self.weekly_off(person_id)

    def holiday(self, person_id: Optional[int], d: date) -> Optional[str]:
        for g in self.groups_of(person_id):
            name = self.group_holidays.get(g, {}).get(d)
            if name is not None:
                return name
        return None

    def leave_on(self, person_id: Optional[int], d: date) -> Optional[_LeaveSpan]:
        if person_id is None:
            return None
        for lv in self.leaves.get(person_id, []):
            if lv.start <= d <= lv.end:
                return lv
        return None

    def loans_on(self, person_id: Optional[int], d: date) -> list[_LoanSpan]:
        if person_id is None:
            return []
        return [ln for ln in self.loans.get(person_id, []) if ln.start <= d <= ln.end]

    def is_calendar_working_day(self, person_id: Optional[int], d: date) -> bool:
        """Working day ignoring leave and loans (weekly-off + holidays only)."""
        return not self.is_weekly_off(person_id, d) and self.holiday(person_id, d) is None

    def base_capacity(self, person_id: Optional[int], d: date) -> float:
        """Capacity before loans are subtracted."""
        key = (person_id, d)
        if key in self._base_cache:
            return self._base_cache[key]
        if not self.is_calendar_working_day(person_id, d):
            cap = 0.0
        else:
            lv = self.leave_on(person_id, d)
            if lv is None:
                cap = 1.0
            elif lv.half_day in ("first", "second") and lv.start == lv.end:
                cap = 0.5
            else:
                cap = 0.0
        self._base_cache[key] = cap
        return cap

    def loan_pct(self, person_id: Optional[int], d: date) -> float:
        return sum(ln.pct for ln in self.loans_on(person_id, d))

    def capacity(self, person_id: Optional[int], d: date) -> float:
        key = (person_id, d)
        if key in self._cap_cache:
            return self._cap_cache[key]
        cap = self.base_capacity(person_id, d)
        if cap > 0:
            cap = max(0.0, cap * (1 - self.loan_pct(person_id, d) / 100.0))
        self._cap_cache[key] = cap
        return cap

    def is_working_day(self, person_id: Optional[int], d: date) -> bool:
        return self.capacity(person_id, d) > 1e-9

    # --------------------------------------------------------------- helpers
    def next_working_day_on_or_after(self, person_id: Optional[int], d: date) -> date:
        for i in range(MAX_SEARCH_DAYS):
            cand = d + timedelta(days=i)
            if self.is_working_day(person_id, cand):
                return cand
        raise NoCapacityError(f"No working day within {MAX_SEARCH_DAYS} days of {d}")

    def next_working_day_after(self, person_id: Optional[int], d: date) -> date:
        return self.next_working_day_on_or_after(person_id, d + timedelta(days=1))

    def prev_working_day_on_or_before(self, person_id: Optional[int], d: date) -> date:
        for i in range(MAX_SEARCH_DAYS):
            cand = d - timedelta(days=i)
            if self.is_working_day(person_id, cand):
                return cand
        raise NoCapacityError(f"No working day within {MAX_SEARCH_DAYS} days before {d}")

    def add_working_days(self, person_id: Optional[int], d: date, n: int) -> date:
        """Move ``n`` working days from ``d`` (n may be negative; 0 returns d)."""
        cur = d
        step = 1 if n >= 0 else -1
        remaining = abs(n)
        guard = 0
        while remaining > 0:
            cur += timedelta(days=step)
            guard += 1
            if guard > MAX_SEARCH_DAYS:
                raise NoCapacityError("add_working_days exceeded search horizon")
            if self.is_working_day(person_id, cur):
                remaining -= 1
        return cur

    def working_days_between(self, person_id: Optional[int], a: date, b: date) -> int:
        """Signed count of working days in (a, b] (or -(b, a] when b < a)."""
        if a == b:
            return 0
        if b > a:
            return sum(1 for i in range(1, (b - a).days + 1) if self.is_working_day(person_id, a + timedelta(days=i)))
        return -sum(1 for i in range(1, (a - b).days + 1) if self.is_working_day(person_id, b + timedelta(days=i)))

    def working_days_in(self, person_id: Optional[int], a: date, b: date) -> int:
        """Count of working days in the closed range [a, b]."""
        if b < a:
            return 0
        return sum(1 for i in range((b - a).days + 1) if self.is_working_day(person_id, a + timedelta(days=i)))

    def effort_in(self, person_id: Optional[int], a: date, b: date, allocation_pct: float) -> float:
        """Effort (working days at 100%) available in [a, b] at the given allocation."""
        if b < a:
            return 0.0
        f = allocation_pct / 100.0
        return sum(self.capacity(person_id, a + timedelta(days=i)) * f for i in range((b - a).days + 1))

    def leave_days_counted(self, person_id: int, start: date, end: date, half_day: str,
                           clip_from: Optional[date] = None, clip_to: Optional[date] = None) -> float:
        """Number of leave days charged (weekly-offs/holidays excluded, half day = 0.5)."""
        a = max(start, clip_from) if clip_from else start
        b = min(end, clip_to) if clip_to else end
        if b < a:
            return 0.0
        days = sum(1 for i in range((b - a).days + 1) if self.is_calendar_working_day(person_id, a + timedelta(days=i)))
        if half_day in ("first", "second") and start == end:
            return 0.5 * days
        return float(days)


def daterange(a: date, b: date):
    for i in range((b - a).days + 1):
        yield a + timedelta(days=i)


def monday_of(d: date) -> date:
    return d - timedelta(days=d.weekday())
