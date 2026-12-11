"""Demo data: 2 projects (~40 tasks, 3 levels), 8 people, 2 groups, holidays,
leave (incl. half-day), loans and 6 weeks of progress logs.

All dates are relative to *today* so the demo always looks "live".
Run with ``python run.py --seed`` or ``python -m app.seed`` from ``backend/``.
"""
from __future__ import annotations

import random
from datetime import date, timedelta
from typing import Any, Optional

from sqlalchemy import delete
from sqlalchemy.orm import Session

from . import models as m
from .db import Base
from .services.calendar import Calendar, monday_of
from .services.progress import log_progress
from .services.rollup import ProjectTree, leaf_planned_percent
from .services.scheduler import reschedule_all

KEEP_TABLES = {"admin_credentials", "settings"}


def wipe(db: Session) -> None:
    for table in reversed(Base.metadata.sorted_tables):
        if table.name not in KEEP_TABLES:
            db.execute(delete(table))
    db.flush()


def _tasks(db: Session, project: m.Project, spec: list[dict[str, Any]], people: dict[str, m.Person],
           parent: Optional[m.Task] = None, refs: Optional[dict[str, m.Task]] = None) -> dict[str, m.Task]:
    refs = {} if refs is None else refs
    for i, item in enumerate(spec):
        item = dict(item)
        children = item.pop("children", [])
        ref = item.pop("ref", None)
        who = item.pop("who", None)
        item.pop("deps", None)
        t = m.Task(
            project_id=project.id,
            parent_id=parent.id if parent else None,
            sort_order=i,
            assignee_id=people[who].id if who else None,
            **item,
        )
        if t.is_milestone:
            t.duration_days = 0
        db.add(t)
        db.flush()
        if ref:
            refs[ref] = t
        if children:
            _tasks(db, project, children, people, t, refs)
    return refs


def _deps(db: Session, refs: dict[str, m.Task], deps: list[tuple]) -> None:
    for d in deps:
        pred, succ = d[0], d[1]
        typ = d[2] if len(d) > 2 else "FS"
        lag = d[3] if len(d) > 3 else 0
        db.add(m.Dependency(predecessor_id=refs[pred].id, successor_id=refs[succ].id, type=typ, lag_days=lag))
    db.flush()


def seed_demo(db: Session, reset: bool = True, today: Optional[date] = None) -> None:
    today = today or date.today()
    rng = random.Random(42)
    if reset:
        wipe(db)
    this_monday = monday_of(today)
    year = today.year

    # ------------------------------------------------------------ groups
    hq = m.CalendarGroup(name="Head Office", color="#2DD4BF", description="Mon–Fri, local public holidays",
                         weekly_off=[5, 6])
    gulf = m.CalendarGroup(name="Gulf Studio", color="#F59E0B", description="Sun–Thu working week",
                           weekly_off=[4, 5])
    db.add_all([hq, gulf])
    db.flush()

    # ------------------------------------------------------------ people
    people_spec = [
        ("E1001", "Ana Morales", "Product Manager", "#2DD4BF", [hq]),
        ("E1002", "Ben Okafor", "Lead Designer", "#F472B6", [hq]),
        ("E1003", "Chen Wei", "Backend Engineer", "#60A5FA", [hq]),
        ("E1004", "Dana Kowalski", "Frontend Engineer", "#A78BFA", [hq]),
        ("E1005", "Elif Yilmaz", "QA Engineer", "#34D399", [hq]),
        ("E2001", "Farid Haddad", "Integration Engineer", "#F59E0B", [gulf]),
        ("E2002", "Grace Mensah", "Mobile Engineer", "#FB7185", [gulf]),
        ("E2003", "Hiro Tanaka", "Tech Lead", "#E0B252", [gulf, hq]),
    ]
    people: dict[str, m.Person] = {}
    for emp, name, role, color, groups in people_spec:
        p = m.Person(employee_no=emp, name=name, role_title=role, color=color,
                     email=name.lower().replace(" ", ".") + "@example.com")
        db.add(p)
        db.flush()
        for g in groups:
            db.add(m.PersonGroup(person_id=p.id, group_id=g.id))
        people[name.split()[0].lower()] = p
    db.flush()

    # ---------------------------------------------------------- holidays
    for y in (year, year + 1):
        for g in (hq, gulf):
            db.add(m.Holiday(date=date(y, 1, 1), name="New Year's Day", group_id=g.id))
        db.add(m.Holiday(date=date(y, 12, 25), name="Christmas Day", group_id=hq.id))
        db.add(m.Holiday(date=date(y, 12, 26), name="Boxing Day", group_id=hq.id))
        db.add(m.Holiday(date=date(y, 5, 1), name="Labour Day", group_id=hq.id))
        db.add(m.Holiday(date=date(y, 12, 2), name="National Day", group_id=gulf.id))
    # a couple of holidays near "now" so the demo shows shading
    fixed = {(date(y, mm, dd)) for y in (year, year + 1) for mm, dd in ((1, 1), (12, 25), (12, 26), (5, 1), (12, 2))}
    company_day = this_monday + timedelta(days=9)  # Wednesday next week
    if company_day not in fixed:
        db.add(m.Holiday(date=company_day, name="Company Founders' Day", group_id=hq.id))
    retreat = this_monday - timedelta(days=19)  # Tuesday three weeks ago
    if retreat not in fixed:
        db.add(m.Holiday(date=retreat, name="Studio Retreat", group_id=gulf.id))

    # ------------------------------------------------------- leave types
    annual = m.LeaveType(name="Annual Leave", color="#2DD4BF", annual_quota_days=20, paid=True)
    sick = m.LeaveType(name="Sick Leave", color="#FB7185", annual_quota_days=10, paid=True)
    training = m.LeaveType(name="Training", color="#60A5FA", annual_quota_days=5, paid=True)
    unpaid = m.LeaveType(name="Unpaid Leave", color="#94A3B8", annual_quota_days=0, paid=False)
    db.add_all([annual, sick, training, unpaid])
    db.flush()
    db.add(m.LeaveQuota(person_id=people["hiro"].id, leave_type_id=annual.id, year=year, quota_days=25))

    def leave(who: str, lt: m.LeaveType, start: date, days: int = 1, half: str = "none", note: str = "") -> None:
        db.add(m.Leave(person_id=people[who].id, leave_type_id=lt.id, start_date=start,
                       end_date=start + timedelta(days=days - 1), half_day=half, note=note))

    leave("ana", annual, this_monday - timedelta(days=21), 5, note="Family trip")
    leave("ben", sick, this_monday - timedelta(days=12), 2)
    leave("chen", annual, this_monday + timedelta(days=14), 5, note="Winter break")
    leave("dana", annual, this_monday + timedelta(days=3), 1, "second", note="Afternoon appointment")
    leave("elif", training, this_monday + timedelta(days=8), 2, note="ISTQB course")
    leave("grace", annual, this_monday + timedelta(days=27), 4)
    leave("farid", sick, this_monday - timedelta(days=6), 1, "first")
    leave("hiro", annual, this_monday + timedelta(days=84), 10, note="Annual holiday")

    # ---------------------------------------------------------- projects
    atlas = m.Project(name="Atlas Platform Relaunch", code="ATL", color="#2DD4BF", status="active",
                      description="Rebuild of the customer web platform on the new design system.",
                      start_date=this_monday - timedelta(weeks=8),
                      target_end_date=this_monday + timedelta(weeks=12, days=4))
    beacon = m.Project(name="Beacon Mobile App", code="BCN", color="#FB7185", status="active",
                       description="First release of the Beacon companion app for iOS and Android.",
                       start_date=this_monday - timedelta(weeks=4),
                       target_end_date=this_monday + timedelta(weeks=14, days=3))
    db.add_all([atlas, beacon])
    db.flush()

    atlas_spec = [
        {"ref": "disc", "name": "Discovery", "who": "ana", "sequential_children": True, "children": [
            {"name": "Stakeholder interviews", "duration_days": 4, "priority": "high"},
            {"name": "Requirements specification", "duration_days": 5, "priority": "high"},
            {"ref": "signoff", "name": "Requirements sign-off", "is_milestone": True, "priority": "critical"},
        ]},
        {"ref": "design", "name": "Design", "who": "ben", "children": [
            {"ref": "ux", "name": "UX research", "duration_days": 5},
            {"ref": "wire", "name": "Wireframes", "duration_days": 6},
            {"ref": "visual", "name": "Visual design", "sequential_children": True, "children": [
                {"name": "Design system tokens", "duration_days": 4},
                {"name": "Page designs", "duration_days": 6},
                {"name": "Design QA", "duration_days": 2, "who": "elif", "allocation_pct": 50},
            ]},
            {"ref": "design_ok", "name": "Design approved", "is_milestone": True, "priority": "critical"},
        ]},
        {"ref": "build", "name": "Build", "children": [
            {"ref": "be", "name": "Backend", "who": "chen", "sequential_children": True, "children": [
                {"ref": "api", "name": "API scaffolding", "duration_days": 4},
                {"name": "Data model & migrations", "duration_days": 5},
                {"name": "Payment integration", "duration_days": 8, "who": "farid", "allocation_pct": 50,
                 "priority": "high"},
            ]},
            {"ref": "fe", "name": "Frontend", "who": "dana", "children": [
                {"ref": "lib", "name": "Component library", "duration_days": 6},
                {"ref": "pages", "name": "Page implementation", "duration_days": 10, "priority": "high"},
                {"ref": "a11y", "name": "Accessibility pass", "duration_days": 3},
            ]},
            {"ref": "build_ok", "name": "Feature complete", "is_milestone": True, "priority": "critical"},
        ]},
        {"ref": "launch", "name": "Launch", "who": "elif", "children": [
            {"ref": "qa", "name": "QA & UAT", "duration_days": 8, "priority": "high"},
            {"ref": "content", "name": "Content migration", "duration_days": 5, "who": "ana", "allocation_pct": 60},
            {"ref": "golive", "name": "Go-live", "is_milestone": True, "priority": "critical", "who": "hiro"},
        ]},
    ]
    a = _tasks(db, atlas, atlas_spec, people)
    _deps(db, a, [
        ("signoff", "design"),
        ("ux", "wire"),
        ("wire", "visual", "SS", 3),
        ("visual", "design_ok"),
        ("design_ok", "fe"),
        ("signoff", "be"),
        ("api", "lib", "SS", 2),
        ("lib", "pages"),
        ("pages", "a11y"),
        ("be", "build_ok"),
        ("a11y", "build_ok"),
        ("build_ok", "qa"),
        ("qa", "content", "SS", 2),
        ("qa", "golive"),
        ("content", "golive"),
    ])

    beacon_spec = [
        {"ref": "plan", "name": "Planning", "who": "hiro", "sequential_children": True, "children": [
            {"name": "Scope & roadmap", "duration_days": 3},
            {"ref": "kickoff", "name": "Kickoff", "is_milestone": True},
        ]},
        {"ref": "dev", "name": "App development", "who": "grace", "children": [
            {"ref": "onb", "name": "Onboarding flow", "sequential_children": True, "children": [
                {"name": "Onboarding screens", "duration_days": 5},
                {"ref": "auth", "name": "Auth integration", "duration_days": 4, "who": "farid"},
            ]},
            {"ref": "core", "name": "Core features", "children": [
                {"ref": "feed", "name": "Activity feed", "duration_days": 8, "priority": "high"},
                {"ref": "notif", "name": "Push notifications", "duration_days": 5, "who": "farid"},
                {"ref": "offline", "name": "Offline mode", "duration_days": 6, "allocation_pct": 50,
                 "who": "hiro"},
            ]},
            {"ref": "beta", "name": "Beta build", "is_milestone": True, "priority": "critical"},
        ]},
        {"ref": "release", "name": "Release", "who": "ana", "children": [
            {"ref": "store", "name": "Store submission", "duration_days": 2, "who": "grace"},
            {"ref": "site", "name": "Marketing site", "duration_days": 6, "who": "dana", "allocation_pct": 50},
            {"ref": "public", "name": "Public launch", "is_milestone": True, "priority": "critical"},
        ]},
    ]
    b = _tasks(db, beacon, beacon_spec, people)
    _deps(db, b, [
        ("kickoff", "dev"),
        ("onb", "feed"),
        ("auth", "notif"),
        ("feed", "beta"),
        ("notif", "beta"),
        ("offline", "beta"),
        ("beta", "store"),
        ("beta", "site", "SS", -5),
        ("store", "public"),
        ("site", "public"),
    ])

    # -------------------------------------------------------------- loans
    db.add(m.Loan(person_id=people["chen"].id, start_date=this_monday - timedelta(days=7),
                  end_date=this_monday + timedelta(days=11), allocation_pct=50,
                  destination_label="Orion client onsite", reason="Production incident support"))
    db.add(m.Loan(person_id=people["dana"].id, start_date=this_monday + timedelta(weeks=3),
                  end_date=this_monday + timedelta(weeks=4, days=4), allocation_pct=40,
                  destination_project_id=beacon.id, reason="Help with the marketing site"))
    db.flush()

    # ----------------------------------------------------- schedule + logs
    reschedule_all(db)
    cal = Calendar.load(db)
    weeks = [this_monday - timedelta(weeks=k) for k in range(5, -1, -1)]
    for project in (atlas, beacon):
        tasks = list(db.query(m.Task).filter(m.Task.project_id == project.id))
        tree = ProjectTree(tasks)
        for tid in tree.leaves:
            t = tree.by_id[tid]
            person = tree.eff_assignee.get(tid)
            pace = rng.uniform(0.7, 1.12)
            cumulative = 0.0
            for w in weeks:
                if w == this_monday and rng.random() < 0.5:
                    continue  # this week not logged yet for some tasks
                week_end = w + timedelta(days=6)
                if t.computed_start is None or t.computed_start > week_end:
                    continue
                planned = leaf_planned_percent(t, person, week_end, cal)
                target = min(100.0, round(planned * pace / 5) * 5)
                if planned >= 100 and t.computed_end and week_end > t.computed_end + timedelta(days=7) \
                        and rng.random() < 0.85:
                    target = 100.0  # most finished-by-plan work is eventually closed out
                if t.is_milestone:
                    target = 100.0 if planned >= 100 else 0.0
                if target <= cumulative:
                    continue
                if rng.random() < 0.35 and cumulative > 0:
                    log_progress(db, tid, w, delta=target - cumulative, note="")
                else:
                    log_progress(db, tid, w, percent_complete=target,
                                 note=rng.choice(["", "", "On track", "Waiting on review", "Good progress"]))
                cumulative = target
    db.query(m.Task).filter(m.Task.name == "Payment integration").update({"status": "blocked"})
    db.commit()


if __name__ == "__main__":  # pragma: no cover
    from . import db as dbmod

    dbmod.init_engine()
    dbmod.create_all()
    s = dbmod.get_session()
    seed_demo(s)
    print("Seeded demo data.")


DEFAULT_LEAVE_TYPES = [
    ("Casual Leave", "#2DD4BF", 12, True),
    ("Sick Leave", "#FB7185", 12, True),
    ("Earned Leave", "#60A5FA", 15, True),
    ("Unpaid Leave", "#94A3B8", 0, False),
]


def ensure_default_leave_types(db: Session) -> bool:
    """Give an empty workspace a starter set of leave types (editable in Settings). Returns True if added."""
    if db.query(m.LeaveType).first() is not None:
        return False
    for name, color, quota, paid in DEFAULT_LEAVE_TYPES:
        db.add(m.LeaveType(name=name, color=color, annual_quota_days=quota, paid=paid))
    db.commit()
    return True
