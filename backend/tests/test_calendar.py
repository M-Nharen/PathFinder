from datetime import date

from app.services.calendar import Calendar, _LeaveSpan, _LoanSpan

MON = date(2026, 1, 5)  # a Monday


def test_default_weekend_off_without_groups():
    cal = Calendar()
    assert cal.capacity(1, MON) == 1.0
    assert cal.capacity(1, date(2026, 1, 10)) == 0.0  # Saturday
    assert cal.capacity(None, date(2026, 1, 11)) == 0.0  # unassigned Sunday


def test_weekly_off_is_union_of_groups():
    cal = Calendar(person_groups={1: [10, 11]}, group_weekly_off={10: [5, 6], 11: [4, 5]})
    assert cal.capacity(1, date(2026, 1, 9)) == 0.0  # Friday off via group 11
    assert cal.capacity(1, date(2026, 1, 8)) == 1.0


def test_custom_weekly_off_replaces_default():
    cal = Calendar(person_groups={1: [10]}, group_weekly_off={10: [4, 5]})
    assert cal.capacity(1, date(2026, 1, 11)) == 1.0  # Sunday is a working day
    assert cal.capacity(1, date(2026, 1, 9)) == 0.0


def test_holiday_in_any_group():
    cal = Calendar(
        person_groups={1: [10, 11], 2: [10]},
        group_weekly_off={10: [5, 6], 11: [5, 6]},
        group_holidays={11: {MON: "New Year (obs)"}},
    )
    assert cal.capacity(1, MON) == 0.0
    assert cal.holiday(1, MON) == "New Year (obs)"
    assert cal.capacity(2, MON) == 1.0
    assert cal.capacity(None, MON) == 1.0  # unassigned ignores holidays


def test_full_and_half_day_leave():
    cal = Calendar(
        leaves={
            1: [
                _LeaveSpan(MON, date(2026, 1, 6), "none", 1, 1),
                _LeaveSpan(date(2026, 1, 8), date(2026, 1, 8), "first", 2, 1),
            ]
        }
    )
    assert cal.capacity(1, MON) == 0.0
    assert cal.capacity(1, date(2026, 1, 6)) == 0.0
    assert cal.capacity(1, date(2026, 1, 7)) == 1.0
    assert cal.capacity(1, date(2026, 1, 8)) == 0.5


def test_loans_reduce_capacity_and_floor_at_zero():
    cal = Calendar(
        loans={
            1: [_LoanSpan(MON, date(2026, 1, 9), 40, 1), _LoanSpan(date(2026, 1, 8), date(2026, 1, 9), 80, 2)],
        },
        leaves={1: [_LeaveSpan(date(2026, 1, 7), date(2026, 1, 7), "second", 3, 1)]},
    )
    assert abs(cal.capacity(1, MON) - 0.6) < 1e-9
    assert abs(cal.capacity(1, date(2026, 1, 7)) - 0.3) < 1e-9  # half day * 60%
    assert cal.capacity(1, date(2026, 1, 8)) == 0.0  # 120% loaned -> floored
    assert cal.capacity(1, date(2026, 1, 10)) == 0.0  # weekend stays 0


def test_working_day_helpers():
    cal = Calendar()
    fri = date(2026, 1, 9)
    assert cal.next_working_day_after(None, fri) == date(2026, 1, 12)
    assert cal.add_working_days(None, fri, 1) == date(2026, 1, 12)
    assert cal.add_working_days(None, date(2026, 1, 12), -1) == fri
    assert cal.working_days_between(None, MON, date(2026, 1, 12)) == 5
    assert cal.working_days_between(None, date(2026, 1, 12), MON) == -5
    assert cal.working_days_in(None, MON, date(2026, 1, 11)) == 5


def test_leave_days_counted_skips_weekends_and_holidays():
    cal = Calendar(person_groups={1: [10]}, group_weekly_off={10: [5, 6]}, group_holidays={10: {MON: "H"}})
    assert cal.leave_days_counted(1, MON, date(2026, 1, 11), "none") == 4
    assert cal.leave_days_counted(1, date(2026, 1, 6), date(2026, 1, 6), "first") == 0.5
