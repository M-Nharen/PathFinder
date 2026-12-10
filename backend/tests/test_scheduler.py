from datetime import date

import pytest

from app.services.calendar import Calendar, _LeaveSpan, _LoanSpan
from app.services.scheduler import CycleError, SDep, STask, check_cycles, schedule

MON = date(2026, 1, 5)  # Monday


def d(day: int) -> date:
    return date(2026, 1, day)


def run(tasks, deps=(), cal=None, start=MON):
    return schedule(list(tasks), list(deps), start, cal or Calendar())


def test_single_task_skips_weekend():
    r = run([STask(1, duration_days=7, assignee_id=1)])
    assert r[1].start == MON
    assert r[1].end == d(13)  # Mon..Fri + Mon..Tue


def test_project_start_on_weekend_rolls_forward():
    r = run([STask(1, duration_days=1)], start=d(3))
    assert r[1].start == MON and r[1].end == MON


def test_fs_dependency_next_working_day():
    r = run([STask(1, duration_days=5), STask(2, duration_days=2)], [SDep(1, 2)])
    assert r[1].end == d(9)  # Friday
    assert r[2].start == d(12)  # next Monday
    assert r[2].end == d(13)


def test_fs_positive_and_negative_lag():
    r = run([STask(1, duration_days=3), STask(2, duration_days=1)], [SDep(1, 2, "FS", 2)])
    # 1 ends Wed 7; +2 working days = Fri 9; next working day = Mon 12
    assert r[2].start == d(12)
    r = run([STask(1, duration_days=3), STask(2, duration_days=1)], [SDep(1, 2, "FS", -1)])
    # Wed 7 - 1 wd = Tue 6 -> next wd Wed 7 (overlap)
    assert r[2].start == d(7)


def test_ss_with_lag():
    r = run([STask(1, duration_days=10), STask(2, duration_days=2)], [SDep(1, 2, "SS", 3)])
    assert r[2].start == d(8)  # Mon + 3 working days = Thu
    assert r[2].end == d(9)
    r = run([STask(1, duration_days=10), STask(2, duration_days=2)], [SDep(1, 2, "SS", 5)])
    assert r[2].start == d(12)  # skips weekend


def test_holiday_extends_duration():
    cal = Calendar(person_groups={1: [10]}, group_weekly_off={10: [5, 6]}, group_holidays={10: {d(7): "H"}})
    r = run([STask(1, duration_days=5, assignee_id=1)], cal=cal)
    assert r[1].end == d(12)
    # unassigned task ignores the group's holiday
    r = run([STask(1, duration_days=5)], cal=cal)
    assert r[1].end == d(9)


def test_leave_pushes_start_and_end():
    cal = Calendar(leaves={1: [_LeaveSpan(MON, d(6), "none", 1, 1)]})
    r = run([STask(1, duration_days=2, assignee_id=1)], cal=cal)
    assert r[1].start == d(7)
    assert r[1].end == d(8)


def test_half_day_leave_adds_half_day():
    cal = Calendar(leaves={1: [_LeaveSpan(d(6), d(6), "first", 1, 1)]})
    r = run([STask(1, duration_days=3, assignee_id=1)], cal=cal)
    # Mon 1 + Tue 0.5 + Wed 1 = 2.5, Thu reaches 3.5 >= 3
    assert r[1].end == d(8)
    r = run([STask(1, duration_days=2.5, assignee_id=1)], cal=cal)
    assert r[1].end == d(7)


def test_loan_reduces_throughput():
    cal = Calendar(loans={1: [_LoanSpan(MON, d(9), 50, 1)]})
    r = run([STask(1, duration_days=5, assignee_id=1)], cal=cal)
    # first week gives 2.5 days, then Mon 12 .. Wed 14 gives 2.5 more
    assert r[1].end == d(14)


def test_full_loan_skips_days():
    cal = Calendar(loans={1: [_LoanSpan(MON, d(6), 100, 1)]})
    r = run([STask(1, duration_days=1, assignee_id=1)], cal=cal)
    assert r[1].start == d(7) and r[1].end == d(7)


def test_fifty_percent_allocation_doubles_duration():
    full = run([STask(1, duration_days=5, assignee_id=1)])
    half = run([STask(1, duration_days=5, assignee_id=1, allocation_pct=50)])
    assert full[1].end == d(9)
    assert half[1].end == d(16)  # 10 working days
    cal = Calendar()
    assert cal.working_days_in(1, half[1].start, half[1].end) == 2 * cal.working_days_in(1, full[1].start, full[1].end)


def test_cycle_detected_with_path():
    tasks = [STask(1, duration_days=1), STask(2, duration_days=1), STask(3, duration_days=1)]
    deps = [SDep(1, 2), SDep(2, 3), SDep(3, 1)]
    with pytest.raises(CycleError) as ei:
        check_cycles(tasks, deps)
    path = ei.value.path
    assert path[0] == path[-1]
    assert set(path) == {1, 2, 3}
    with pytest.raises(CycleError):
        run(tasks, deps)


def test_dependency_on_own_ancestor_is_cycle():
    tasks = [STask(1), STask(2, parent_id=1, duration_days=1)]
    with pytest.raises(CycleError):
        check_cycles(tasks, [SDep(2, 1)])
    with pytest.raises(CycleError):
        check_cycles(tasks, [SDep(1, 2)])


def test_pinned_start_before_dependency_sets_conflict():
    tasks = [STask(1, duration_days=5), STask(2, duration_days=1, pinned_start=d(7))]
    r = run(tasks, [SDep(1, 2)])
    assert r[2].start == d(7)  # pinned kept
    assert r[2].conflict and "before earliest" in r[2].conflict
    assert r[1].conflict is None


def test_pinned_start_after_dependency_no_conflict():
    r = run([STask(1, duration_days=1), STask(2, duration_days=1, pinned_start=d(14))], [SDep(1, 2)])
    assert r[2].start == d(14) and r[2].end == d(14) and r[2].conflict is None


def test_pinned_end_conflicts():
    r = run([STask(1, duration_days=5, pinned_end=d(7))])
    assert r[1].end == d(7)
    assert r[1].conflict and "allows only" in r[1].conflict
    r = run([STask(1, duration_days=1, pinned_start=d(12), pinned_end=d(8))])
    assert "before start" in r[1].conflict
    r = run([STask(1, pinned_start=d(6), pinned_end=d(8))])
    assert r[1].start == d(6) and r[1].end == d(8) and r[1].conflict is None


def test_milestone_zero_duration():
    r = run([STask(1, duration_days=3), STask(2, is_milestone=True, duration_days=0)], [SDep(1, 2)])
    assert r[2].start == r[2].end == d(8)


def test_parent_rollup_and_inherited_predecessors():
    tasks = [
        STask(1, duration_days=3),
        STask(10, sort_order=1),
        STask(11, parent_id=10, sort_order=0, duration_days=2),
        STask(12, parent_id=10, sort_order=1, duration_days=4),
    ]
    r = run(tasks, [SDep(1, 10)])
    # children inherit parent's predecessor 1 (ends Wed 7)
    assert r[11].start == d(8) and r[12].start == d(8)
    assert r[11].end == d(9)
    assert r[12].end == d(13)
    assert r[10].start == d(8) and r[10].end == d(13)


def test_sequential_children_chain():
    tasks = [
        STask(10, sequential_children=True),
        STask(11, parent_id=10, sort_order=0, duration_days=2),
        STask(12, parent_id=10, sort_order=1, duration_days=2),
        STask(13, parent_id=10, sort_order=2, duration_days=1),
    ]
    r = run(tasks)
    assert (r[11].start, r[11].end) == (d(5), d(6))
    assert (r[12].start, r[12].end) == (d(7), d(8))
    assert (r[13].start, r[13].end) == (d(9), d(9))
    assert (r[10].start, r[10].end) == (d(5), d(9))


def test_inherited_assignee_uses_their_calendar():
    cal = Calendar(leaves={7: [_LeaveSpan(MON, MON, "none", 1, 1)]})
    tasks = [STask(10, assignee_id=7), STask(11, parent_id=10, duration_days=1)]
    r = run(tasks, cal=cal)
    assert r[11].effective_assignee_id == 7
    assert r[11].start == d(6)


def test_critical_path_and_slack():
    tasks = [
        STask(1, duration_days=5),
        STask(2, duration_days=5),
        STask(3, duration_days=2),
        STask(4, duration_days=1),
    ]
    deps = [SDep(1, 2), SDep(3, 4)]
    r = run(tasks, deps)
    assert r[1].is_critical and r[2].is_critical
    assert r[1].slack_days == 0 and r[2].slack_days == 0
    assert not r[3].is_critical and not r[4].is_critical
    # 3+4 finish Thu 7 (3 days); project ends Fri 16 -> 7 working days of slack
    assert r[4].slack_days == 7
    assert r[3].slack_days == 7


def test_ss_slack():
    tasks = [STask(1, duration_days=10), STask(2, duration_days=2)]
    r = run(tasks, [SDep(1, 2, "SS", 0)])
    assert r[1].slack_days == 0
    assert r[2].slack_days == 8


def test_parent_slack_is_min_of_children():
    tasks = [
        STask(10),
        STask(11, parent_id=10, duration_days=5),
        STask(12, parent_id=10, duration_days=2),
    ]
    r = run(tasks)
    assert r[11].is_critical and not r[12].is_critical
    assert r[10].slack_days == 0 and r[10].is_critical
