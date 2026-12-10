from datetime import date

import pytest

from app import models as m
from app.services.calendar import Calendar
from app.services.progress import ProgressError, log_progress
from app.services.rollup import ProjectTree, health_of, latest_percents, leaf_planned_percent, project_progress
from app.services.scheduler import reschedule_project

MON = date(2026, 1, 5)


def make_project(db, tasks_spec):
    p = m.Project(name="P", code="P", start_date=MON)
    db.add(p)
    db.flush()
    ids = {}
    for key, parent, kwargs in tasks_spec:
        t = m.Task(project_id=p.id, parent_id=ids.get(parent), name=key, **kwargs)
        db.add(t)
        db.flush()
        ids[key] = t.id
    reschedule_project(db, p.id)
    db.commit()
    return p, ids


def test_weighted_parent_rollup(db):
    p, ids = make_project(db, [
        ("root", None, {}),
        ("a", "root", {"duration_days": 2, "sort_order": 0}),
        ("b", "root", {"duration_days": 8, "sort_order": 1}),
        ("ms", "root", {"is_milestone": True, "duration_days": 0, "sort_order": 2}),
    ])
    log_progress(db, ids["a"], MON, percent_complete=100)
    log_progress(db, ids["b"], MON, percent_complete=50)
    log_progress(db, ids["ms"], MON, percent_complete=100)  # weight 0 -> no effect
    db.commit()
    pp = project_progress(db, p.id, today=MON)
    # (100*2 + 50*8 + 100*0) / 10 = 60
    assert pp.percent[ids["root"]] == pytest.approx(60)
    assert pp.project_percent == pytest.approx(60)


def test_explicit_weight_overrides_duration(db):
    p, ids = make_project(db, [
        ("root", None, {}),
        ("a", "root", {"duration_days": 2, "weight": 3, "sort_order": 0}),
        ("b", "root", {"duration_days": 8, "weight": 1, "sort_order": 1}),
    ])
    log_progress(db, ids["a"], MON, percent_complete=100)
    db.commit()
    pp = project_progress(db, p.id, today=MON)
    assert pp.percent[ids["root"]] == pytest.approx(75)


def test_nested_parent_weight_is_sum_of_children(db):
    p, ids = make_project(db, [
        ("x", None, {"sort_order": 0}),
        ("x1", "x", {"duration_days": 3}),
        ("x2", "x", {"duration_days": 3, "sort_order": 1}),
        ("y", None, {"duration_days": 4, "sort_order": 1}),
    ])
    log_progress(db, ids["x1"], MON, percent_complete=100)
    db.commit()
    pp = project_progress(db, p.id, today=MON)
    assert pp.tree.weight(ids["x"]) == 6
    assert pp.percent[ids["x"]] == pytest.approx(50)
    assert pp.project_percent == pytest.approx(30)  # (50*6 + 0*4)/10


def test_delta_progress_accumulates_and_clamps(db):
    p, ids = make_project(db, [("a", None, {"duration_days": 10})])
    tid = ids["a"]
    log_progress(db, tid, MON, delta=30)
    log_progress(db, tid, date(2026, 1, 12), delta=25)
    db.commit()
    assert latest_percents(db, [tid])[tid] == 55
    log2 = log_progress(db, tid, date(2026, 1, 21), delta=80)  # mid-week -> normalised to Monday
    assert log2.week_start == date(2026, 1, 19)
    assert log2.percent_complete == 100
    assert log2.delta_entered == 80
    assert db.get(m.Task, tid).status == "done"


def test_delta_uses_previous_week_and_upserts(db):
    p, ids = make_project(db, [("a", None, {"duration_days": 10})])
    tid = ids["a"]
    log_progress(db, tid, MON, percent_complete=20)
    log_progress(db, tid, date(2026, 1, 12), delta=10)
    log_progress(db, tid, date(2026, 1, 12), delta=15)  # re-entry replaces, based on previous week
    db.commit()
    logs = db.query(m.ProgressLog).filter_by(task_id=tid).order_by(m.ProgressLog.week_start).all()
    assert [lg.percent_complete for lg in logs] == [20, 35]
    assert db.get(m.Task, tid).status == "in_progress"


def test_progress_rejected_on_parent(db):
    p, ids = make_project(db, [("root", None, {}), ("a", "root", {"duration_days": 1})])
    with pytest.raises(ProgressError):
        log_progress(db, ids["root"], MON, percent_complete=10)


def test_planned_percent_working_days(db):
    p, ids = make_project(db, [("a", None, {"duration_days": 10})])  # Mon 5 .. Fri 16
    t = db.get(m.Task, ids["a"])
    cal = Calendar()
    assert leaf_planned_percent(t, None, date(2026, 1, 4), cal) == 0
    assert leaf_planned_percent(t, None, date(2026, 1, 9), cal) == pytest.approx(50)
    assert leaf_planned_percent(t, None, date(2026, 1, 11), cal) == pytest.approx(50)  # weekend adds nothing
    assert leaf_planned_percent(t, None, date(2026, 1, 16), cal) == 100


def test_health_thresholds():
    end = date(2026, 2, 1)
    today = date(2026, 1, 15)
    assert health_of(50, 54, end, today) == "on_track"
    assert health_of(50, 55, end, today) == "on_track"  # exactly -5 is on track
    assert health_of(50, 60, end, today) == "at_risk"
    assert health_of(50, 66, end, today) == "late"
    assert health_of(99, 100, date(2026, 1, 10), today) == "late"  # past end and < 100
    assert health_of(100, 100, date(2026, 1, 10), today) == "on_track"


def test_tree_wbs_and_depth(db):
    p, ids = make_project(db, [
        ("a", None, {"sort_order": 0}),
        ("a1", "a", {"duration_days": 1}),
        ("a1x", "a1", {"duration_days": 1}),
        ("b", None, {"sort_order": 1, "duration_days": 1}),
    ])
    tree = ProjectTree(db.query(m.Task).all())
    assert tree.wbs[ids["a1x"]] == "1.1.1"
    assert tree.depth[ids["a1x"]] == 2
    assert tree.wbs[ids["b"]] == "2"
    assert tree.path(ids["a1x"]) == ["a", "a1"]
