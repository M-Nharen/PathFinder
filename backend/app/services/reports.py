"""Portfolio / project reports: actual vs planned %, variance, health, burn-up."""
from __future__ import annotations

import io
from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .calendar import Calendar, daterange, monday_of
from .rollup import ProjectProgress, health_of, leaf_planned_percent, project_progress
from .workload import assignments, is_overloaded, load_on

MAX_BURNUP_WEEKS = 260


def _r(v: Optional[float]) -> Optional[float]:
    return None if v is None else round(v, 2)


def burnup(db: Session, pp: ProjectProgress, project: m.Project, today: date, cal: Calendar) -> list[dict]:
    """Weekly actual (reconstructed from ProgressLog) vs planned percent."""
    tree = pp.tree
    leaves = tree.leaves
    if not leaves:
        return []
    start = monday_of(pp.start or project.start_date)
    last = max(d for d in [pp.end, project.target_end_date, today] if d is not None)
    end = monday_of(last)
    logs: dict[int, list[tuple[date, float]]] = defaultdict(list)
    for lg in db.scalars(
        select(m.ProgressLog).where(m.ProgressLog.task_id.in_(leaves)).order_by(m.ProgressLog.week_start)
    ):
        logs[lg.task_id].append((lg.week_start, float(lg.percent_complete)))
    current_week = monday_of(today)
    out = []
    w = start
    n = 0
    while w <= end and n < MAX_BURNUP_WEEKS:
        week_end = w + timedelta(days=6)
        planned_leaf = {
            tid: leaf_planned_percent(tree.by_id[tid], tree.eff_assignee.get(tid), week_end, cal) for tid in leaves
        }
        planned = tree.total(tree.rollup(planned_leaf))
        actual: Optional[float] = None
        if w <= current_week:
            actual_leaf = {}
            for tid in leaves:
                val = 0.0
                for ws, pct in logs.get(tid, []):
                    if ws <= w:
                        val = pct
                    else:
                        break
                actual_leaf[tid] = val
            actual = tree.total(tree.rollup(actual_leaf))
        out.append({"week": w, "actual": _r(actual), "planned": _r(planned)})
        w += timedelta(days=7)
        n += 1
    return out


def project_report(db: Session, project: m.Project, today: date, cal: Optional[Calendar] = None) -> dict[str, Any]:
    cal = cal or Calendar.load(db)
    pp = project_progress(db, project.id, today, cal)
    tree = pp.tree
    people = {p.id: p for p in db.scalars(select(m.Person))}

    def task_row(tid: int) -> dict[str, Any]:
        t = tree.by_id[tid]
        pid = tree.eff_assignee.get(tid)
        return {
            "task_id": tid,
            "name": t.name,
            "wbs": tree.wbs.get(tid, ""),
            "path": tree.path(tid),
            "assignee_id": pid,
            "assignee_name": people[pid].name if pid in people else None,
            "start": t.computed_start,
            "end": t.computed_end,
            "percent": _r(pp.percent.get(tid, 0.0)),
            "planned_percent": _r(pp.planned.get(tid, 0.0)),
            "variance": _r(pp.percent.get(tid, 0.0) - pp.planned.get(tid, 0.0)),
            "status": t.status,
            "is_critical": t.is_critical,
            "slack_days": t.slack_days,
        }

    late, at_risk = [], []
    for tid in tree.leaves:
        t = tree.by_id[tid]
        if t.status == "done" or pp.percent.get(tid, 0) >= 100:
            continue
        h = pp.task_health(tid, today)
        if h == "late":
            late.append(task_row(tid))
        elif h == "at_risk":
            at_risk.append(task_row(tid))

    # per-person contribution (leaf weights)
    per: dict[Optional[int], dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for tid in tree.leaves:
        pid = tree.eff_assignee.get(tid)
        w = tree.weight(tid)
        row = per[pid]
        row["task_count"] += 1
        row["weight"] += w
        row["done_days"] += w * pp.percent.get(tid, 0.0) / 100
        row["planned_days"] += w * pp.planned.get(tid, 0.0) / 100
        if tree.by_id[tid].status == "done" or pp.percent.get(tid, 0) >= 100:
            row["done_count"] += 1
    per_person = []
    for pid, row in per.items():
        weight = row["weight"]
        per_person.append(
            {
                "person_id": pid,
                "name": people[pid].name if pid in people else "Unassigned",
                "color": people[pid].color if pid in people else None,
                "task_count": int(row["task_count"]),
                "done_count": int(row["done_count"]),
                "weight": _r(weight),
                "done_days": _r(row["done_days"]),
                "planned_days": _r(row["planned_days"]),
                "percent": _r(100 * row["done_days"] / weight) if weight else 0.0,
            }
        )
    per_person.sort(key=lambda r: -(r["weight"] or 0))

    milestones = []
    for tid in tree.order:
        t = tree.by_id[tid]
        if not t.is_milestone:
            continue
        done = t.status == "done" or pp.percent.get(tid, 0) >= 100
        milestones.append(
            {
                "task_id": tid,
                "name": t.name,
                "date": t.computed_start,
                "percent": _r(pp.percent.get(tid, 0.0)),
                "done": done,
                "late": (not done) and t.computed_start is not None and t.computed_start < today,
                "is_critical": t.is_critical,
                "slack_days": t.slack_days,
            }
        )

    phases = [
        {
            "task_id": tid,
            "name": tree.by_id[tid].name,
            "percent": _r(pp.percent.get(tid, 0.0)),
            "planned_percent": _r(pp.planned.get(tid, 0.0)),
            "start": tree.by_id[tid].computed_start,
            "end": tree.by_id[tid].computed_end,
            "health": pp.task_health(tid, today),
        }
        for tid in tree.roots
    ]

    # leave & loan impact (working days lost by people on this project within its span)
    leave_impact, loan_impact = [], []
    if pp.start and pp.end:
        project_people = {tree.eff_assignee.get(t) for t in tree.leaves} - {None}
        leave_types = {lt.id: lt.name for lt in db.scalars(select(m.LeaveType))}
        for lv in db.scalars(
            select(m.Leave).where(m.Leave.start_date <= pp.end, m.Leave.end_date >= pp.start)
        ):
            if lv.person_id not in project_people:
                continue
            days = cal.leave_days_counted(lv.person_id, lv.start_date, lv.end_date, lv.half_day, pp.start, pp.end)
            if days > 0:
                leave_impact.append(
                    {
                        "leave_id": lv.id,
                        "person_id": lv.person_id,
                        "name": people[lv.person_id].name if lv.person_id in people else "",
                        "leave_type": leave_types.get(lv.leave_type_id, ""),
                        "start": lv.start_date,
                        "end": lv.end_date,
                        "days": days,
                    }
                )
        for ln in db.scalars(select(m.Loan).where(m.Loan.start_date <= pp.end, m.Loan.end_date >= pp.start)):
            if ln.person_id not in project_people:
                continue
            days = sum(
                cal.base_capacity(ln.person_id, d) * ln.allocation_pct / 100
                for d in daterange(max(ln.start_date, pp.start), min(ln.end_date, pp.end))
            )
            loan_impact.append(
                {
                    "loan_id": ln.id,
                    "person_id": ln.person_id,
                    "name": people[ln.person_id].name if ln.person_id in people else "",
                    "start": ln.start_date,
                    "end": ln.end_date,
                    "allocation_pct": ln.allocation_pct,
                    "destination_project_id": ln.destination_project_id,
                    "destination_label": ln.destination_label,
                    "days": _r(days),
                }
            )

    target = project.target_end_date
    health = pp.health(today) if tree.order else "on_track"
    return {
        "project_id": project.id,
        "name": project.name,
        "code": project.code,
        "color": project.color,
        "status": project.status,
        "start": pp.start or project.start_date,
        "end": pp.end,
        "target_end_date": target,
        "days_to_target": (target - today).days if target else None,
        "forecast_slip_days": (pp.end - target).days if (target and pp.end) else None,
        "percent": _r(pp.project_percent),
        "planned_percent": _r(pp.project_planned),
        "variance": _r(pp.variance),
        "health": health,
        "task_count": len(tree.order),
        "leaf_count": len(tree.leaves),
        "done_count": sum(
            1 for t in tree.leaves if tree.by_id[t].status == "done" or pp.percent.get(t, 0) >= 100
        ),
        "conflicts": [
            {"task_id": t.id, "name": t.name, "conflict": t.conflict} for t in tree.by_id.values() if t.conflict
        ],
        "burnup": burnup(db, pp, project, today, cal),
        "late_tasks": late,
        "at_risk": at_risk,
        "per_person": per_person,
        "milestones": milestones,
        "phases": phases,
        "leave_impact": leave_impact,
        "loan_impact": loan_impact,
        "tasks": [task_row(tid) for tid in tree.order],
    }


def portfolio(db: Session, today: date, cal: Optional[Calendar] = None) -> dict[str, Any]:
    cal = cal or Calendar.load(db)
    rows = []
    for p in db.scalars(select(m.Project).order_by(m.Project.id)):
        pp = project_progress(db, p.id, today, cal)
        tree = pp.tree
        late = sum(
            1
            for t in tree.leaves
            if tree.by_id[t].status != "done"
            and pp.percent.get(t, 0) < 100
            and pp.task_health(t, today) == "late"
        )
        rows.append(
            {
                "project_id": p.id,
                "name": p.name,
                "code": p.code,
                "color": p.color,
                "status": p.status,
                "start": pp.start or p.start_date,
                "end": pp.end,
                "target_end_date": p.target_end_date,
                "days_to_target": (p.target_end_date - today).days if p.target_end_date else None,
                "percent": _r(pp.project_percent),
                "planned_percent": _r(pp.project_planned),
                "variance": _r(pp.variance),
                "health": pp.health(today) if tree.order else "on_track",
                "task_count": len(tree.order),
                "late_count": late,
                "critical_count": sum(1 for t in tree.leaves if tree.by_id[t].is_critical),
            }
        )
    active = [r for r in rows if r["status"] not in ("archived", "done")]

    # people overloaded in the next 14 days
    horizon = [today + timedelta(days=i) for i in range(14)]
    asg = assignments(db)
    overloaded = []
    for person in db.scalars(select(m.Person).where(m.Person.active.is_(True))):
        days = [
            d for d in horizon
            if is_overloaded(load_on(cal, person.id, d, asg.get(person.id, []))[0], cal.capacity(person.id, d))
        ]
        if days:
            overloaded.append({"person_id": person.id, "name": person.name, "days": len(days), "first_day": days[0]})

    week_start = monday_of(today)
    week_end = week_start + timedelta(days=6)
    on_leave = sorted(
        {
            lv.person_id
            for lv in db.scalars(select(m.Leave).where(m.Leave.start_date <= week_end, m.Leave.end_date >= week_start))
        }
    )
    avg = lambda key: _r(sum(r[key] for r in active) / len(active)) if active else 0.0  # noqa: E731
    return {
        "as_of": today,
        "kpis": {
            "project_count": len(rows),
            "active_projects": len(active),
            "avg_percent": avg("percent"),
            "avg_planned_percent": avg("planned_percent"),
            "on_track": sum(1 for r in active if r["health"] == "on_track"),
            "at_risk": sum(1 for r in active if r["health"] == "at_risk"),
            "late": sum(1 for r in active if r["health"] == "late"),
            "late_tasks": sum(r["late_count"] for r in active),
            "overloaded_people": len(overloaded),
            "people_on_leave_this_week": len(on_leave),
        },
        "projects": rows,
        "overloaded_people": overloaded,
        "people_on_leave_this_week": on_leave,
    }


def project_xlsx(db: Session, project: m.Project, today: date) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter

    rep = project_report(db, project, today)
    wb = Workbook()
    head_font = Font(bold=True, color="FFFFFF")
    head_fill = PatternFill("solid", fgColor="0B1220")

    def sheet(ws, headers: list[str], rows: list[list[Any]]) -> None:
        ws.append(headers)
        for c in ws[1]:
            c.font, c.fill = head_font, head_fill
        for r in rows:
            ws.append(r)
        for i, h in enumerate(headers, start=1):
            width = max([len(str(h))] + [len(str(r[i - 1])) for r in rows if r[i - 1] is not None] + [8])
            ws.column_dimensions[get_column_letter(i)].width = min(60, width + 2)
        ws.freeze_panes = "A2"

    ws = wb.active
    ws.title = "Summary"
    summary = [
        ["Project", rep["name"]],
        ["Code", rep["code"]],
        ["Status", rep["status"]],
        ["As of", today],
        ["Start", rep["start"]],
        ["Forecast end", rep["end"]],
        ["Target end", rep["target_end_date"]],
        ["Days to target", rep["days_to_target"]],
        ["Actual %", rep["percent"]],
        ["Planned %", rep["planned_percent"]],
        ["Variance (pp)", rep["variance"]],
        ["Health", rep["health"]],
        ["Tasks", rep["task_count"]],
        ["Late tasks", len(rep["late_tasks"])],
        ["At-risk tasks", len(rep["at_risk"])],
    ]
    sheet(ws, ["Metric", "Value"], summary)

    sheet(
        wb.create_sheet("Tasks"),
        ["WBS", "Task", "Assignee", "Start", "End", "Actual %", "Planned %", "Variance", "Status", "Critical", "Slack"],
        [
            [t["wbs"], t["name"], t["assignee_name"] or "", t["start"], t["end"], t["percent"], t["planned_percent"],
             t["variance"], t["status"], "yes" if t["is_critical"] else "", t["slack_days"]]
            for t in rep["tasks"]
        ],
    )
    sheet(
        wb.create_sheet("Burn-up"),
        ["Week", "Actual %", "Planned %"],
        [[b["week"], b["actual"], b["planned"]] for b in rep["burnup"]],
    )
    sheet(
        wb.create_sheet("People"),
        ["Person", "Tasks", "Done", "Effort (days)", "Done (days)", "Planned (days)", "Actual %"],
        [[p["name"], p["task_count"], p["done_count"], p["weight"], p["done_days"], p["planned_days"], p["percent"]]
         for p in rep["per_person"]],
    )
    sheet(
        wb.create_sheet("Milestones"),
        ["Milestone", "Date", "Done", "Late", "Critical"],
        [[x["name"], x["date"], "yes" if x["done"] else "", "yes" if x["late"] else "",
          "yes" if x["is_critical"] else ""] for x in rep["milestones"]],
    )
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


__all__ = ["portfolio", "project_report", "project_xlsx", "burnup", "health_of"]
