from datetime import date, timedelta

import pytest

MON = "2026-01-05"


def mk_project(c, **kw):
    body = {"name": "Apollo", "code": "AP", "start_date": MON, **kw}
    r = c.post("/api/projects", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def mk_task(c, project_id, **kw):
    r = c.post("/api/tasks", json={"project_id": project_id, "name": kw.pop("name", "T"), **kw})
    assert r.status_code == 201, r.text
    return r.json()


# ------------------------------------------------------------------ auth
def test_reads_open_writes_need_admin(client):
    assert client.get("/api/projects").status_code == 200
    r = client.post("/api/projects", json={"name": "X", "start_date": MON})
    assert r.status_code == 401
    assert r.json() == {"detail": "Admin login required", "code": "unauthorized"}
    assert client.get("/api/auth/me").json() == {"is_admin": False}


def test_login_logout_and_bad_password(client):
    r = client.post("/api/auth/login", json={"password": "nope"})
    assert r.status_code == 401 and r.json()["code"] == "invalid_password"
    r = client.post("/api/auth/login", json={"password": "secret", "remember": True})
    assert r.status_code == 200
    cookie = r.headers["set-cookie"]
    assert "pf_session=" in cookie and "HttpOnly" in cookie and "Max-Age=2592000" in cookie
    assert client.get("/api/auth/me").json() == {"is_admin": True}
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").json() == {"is_admin": False}


def test_session_cookie_without_remember(client):
    r = client.post("/api/auth/login", json={"password": "secret", "remember": False})
    assert "Max-Age" not in r.headers["set-cookie"]
    assert client.get("/api/auth/me").json()["is_admin"] is True


def test_change_password_invalidates_old_sessions(admin):
    old_cookie = admin.cookies.get("pf_session")
    r = admin.post("/api/auth/change-password", json={"old": "wrong", "new": "newpass"})
    assert r.status_code == 400
    r = admin.post("/api/auth/change-password", json={"old": "secret", "new": "newpass"})
    assert r.status_code == 200
    assert admin.get("/api/auth/me").json()["is_admin"] is True  # new cookie issued
    admin.cookies.set("pf_session", old_cookie)
    assert admin.get("/api/auth/me").json()["is_admin"] is False
    assert admin.post("/api/auth/login", json={"password": "newpass"}).status_code == 200


def test_tampered_cookie_rejected(client):
    client.cookies.set("pf_session", "garbage.token")
    assert client.get("/api/auth/me").json()["is_admin"] is False


# -------------------------------------------------------- projects/tasks
def test_project_task_flow_and_scheduling(admin):
    p = mk_project(admin)
    a = mk_task(admin, p["id"], name="A", duration_days=5)
    b = mk_task(admin, p["id"], name="B", duration_days=2)
    r = admin.post("/api/dependencies", json={"predecessor_id": a["id"], "successor_id": b["id"]})
    assert r.status_code == 201
    tasks = {t["name"]: t for t in admin.get(f"/api/projects/{p['id']}/tasks").json()}
    assert tasks["A"]["computed_start"] == "2026-01-05" and tasks["A"]["computed_end"] == "2026-01-09"
    assert tasks["B"]["computed_start"] == "2026-01-12" and tasks["B"]["computed_end"] == "2026-01-13"
    assert tasks["A"]["is_critical"] and tasks["B"]["is_critical"]
    for key in ("depth", "effective_assignee_id", "percent", "planned_percent", "wbs", "slack_days", "conflict"):
        assert key in tasks["A"]

    g = admin.get(f"/api/projects/{p['id']}/gantt").json()
    assert g["range"] == {"start": "2026-01-05", "end": "2026-01-13"}
    assert set(g["critical_ids"]) == {a["id"], b["id"]}
    assert len(g["dependencies"]) == 1

    # changing duration reschedules successors
    admin.patch(f"/api/tasks/{a['id']}", json={"duration_days": 6})
    tb = admin.get(f"/api/tasks/{b['id']}").json()
    assert tb["computed_start"] == "2026-01-13"

    # project start change shifts everything
    admin.patch(f"/api/projects/{p['id']}", json={"start_date": "2026-01-12"})
    assert admin.get(f"/api/tasks/{a['id']}").json()["computed_start"] == "2026-01-12"


def test_cycle_rejected_with_path(admin):
    p = mk_project(admin)
    ids = [mk_task(admin, p["id"], name=n, duration_days=1)["id"] for n in "XYZ"]
    admin.post("/api/dependencies", json={"predecessor_id": ids[0], "successor_id": ids[1]})
    admin.post("/api/dependencies", json={"predecessor_id": ids[1], "successor_id": ids[2]})
    r = admin.post("/api/dependencies", json={"predecessor_id": ids[2], "successor_id": ids[0]})
    assert r.status_code == 409
    body = r.json()
    assert body["code"] == "cycle"
    assert body["cycle"][0] == body["cycle"][-1]
    assert set(body["cycle"]) == set(ids)
    assert "X" in body["detail"]


def test_dependency_validation(admin):
    p = mk_project(admin)
    q = mk_project(admin, name="Other")
    parent = mk_task(admin, p["id"], name="Parent")
    child = mk_task(admin, p["id"], name="Child", parent_id=parent["id"], duration_days=1)
    other = mk_task(admin, q["id"], name="Elsewhere", duration_days=1)
    r = admin.post("/api/dependencies", json={"predecessor_id": child["id"], "successor_id": child["id"]})
    assert r.status_code == 400
    r = admin.post("/api/dependencies", json={"predecessor_id": child["id"], "successor_id": other["id"]})
    assert r.json()["code"] == "cross_project"
    r = admin.post("/api/dependencies", json={"predecessor_id": parent["id"], "successor_id": child["id"]})
    assert r.status_code == 400
    sib = mk_task(admin, p["id"], name="Sib", duration_days=1)
    assert admin.post("/api/dependencies", json={"predecessor_id": sib["id"], "successor_id": parent["id"]}).status_code == 201
    r = admin.post("/api/dependencies", json={"predecessor_id": sib["id"], "successor_id": parent["id"]})
    assert r.status_code == 409 and r.json()["code"] == "duplicate"
    # child inherits the parent's predecessor
    assert admin.get(f"/api/tasks/{child['id']}").json()["computed_start"] == "2026-01-06"


def test_sequential_children_patch_can_create_cycle(admin):
    p = mk_project(admin)
    par = mk_task(admin, p["id"], name="Par")
    c1 = mk_task(admin, p["id"], name="C1", parent_id=par["id"], duration_days=1)
    c2 = mk_task(admin, p["id"], name="C2", parent_id=par["id"], duration_days=1)
    admin.post("/api/dependencies", json={"predecessor_id": c2["id"], "successor_id": c1["id"]})
    r = admin.patch(f"/api/tasks/{par['id']}", json={"sequential_children": True})
    assert r.status_code == 409 and r.json()["code"] == "cycle"
    assert admin.get(f"/api/tasks/{par['id']}").json()["sequential_children"] is False


def test_move_reorder_and_reparent(admin):
    p = mk_project(admin)
    a = mk_task(admin, p["id"], name="A", duration_days=1)
    b = mk_task(admin, p["id"], name="B", duration_days=1)
    c = mk_task(admin, p["id"], name="C", duration_days=1)
    r = admin.post(f"/api/tasks/{c['id']}/move", json={"parent_id": None, "sort_order": 0})
    assert r.status_code == 200
    names = [t["name"] for t in admin.get(f"/api/projects/{p['id']}/tasks").json()]
    assert names == ["C", "A", "B"]
    r = admin.post(f"/api/tasks/{b['id']}/move", json={"parent_id": a["id"], "sort_order": 0})
    rows = admin.get(f"/api/projects/{p['id']}/tasks").json()
    assert [(t["name"], t["depth"], t["wbs"]) for t in rows] == [("C", 0, "1"), ("A", 0, "2"), ("B", 1, "2.1")]
    r = admin.post(f"/api/tasks/{a['id']}/move", json={"parent_id": b["id"], "sort_order": 0})
    assert r.status_code == 400


def test_delete_task_cascades_subtree(admin):
    p = mk_project(admin)
    a = mk_task(admin, p["id"], name="A")
    a1 = mk_task(admin, p["id"], name="A1", parent_id=a["id"], duration_days=1)
    mk_task(admin, p["id"], name="B", duration_days=1)
    assert admin.delete(f"/api/tasks/{a['id']}").status_code == 204
    assert admin.get(f"/api/tasks/{a1['id']}").status_code == 404
    rows = admin.get(f"/api/projects/{p['id']}/tasks").json()
    assert [(t["name"], t["sort_order"]) for t in rows] == [("B", 0)]
    assert admin.delete(f"/api/projects/{p['id']}").status_code == 204
    assert admin.get(f"/api/projects/{p['id']}").status_code == 404


def test_inherited_assignee_and_leave_effect(admin):
    lt = admin.post("/api/leave-types", json={"name": "Annual", "annual_quota_days": 20}).json()
    person = admin.post("/api/people", json={"employee_no": "E1", "name": "Ada Lovelace"}).json()
    assert person["avatar_initials"] == "AL"
    p = mk_project(admin)
    par = mk_task(admin, p["id"], name="Par", assignee_id=person["id"])
    ch = mk_task(admin, p["id"], name="Ch", parent_id=par["id"], duration_days=2)
    t = admin.get(f"/api/tasks/{ch['id']}").json()
    assert t["assignee_id"] is None and t["effective_assignee_id"] == person["id"]
    assert t["computed_end"] == "2026-01-06"
    r = admin.post("/api/leave", json={"person_id": person["id"], "leave_type_id": lt["id"],
                                       "start_date": "2026-01-06", "end_date": "2026-01-06", "half_day": "first"})
    assert r.status_code == 201 and r.json()["days"] == 0.5
    assert admin.get(f"/api/tasks/{ch['id']}").json()["computed_end"] == "2026-01-07"


def test_validation_error_format(admin):
    r = admin.post("/api/projects", json={"name": ""})
    assert r.status_code == 422
    assert r.json()["code"] == "validation_error" and isinstance(r.json()["detail"], str)
    assert admin.get("/api/projects/999").json() == {"detail": "Project 999 not found", "code": "not_found"}


# ---------------------------------------------------------------- people
def test_people_crud_and_rename_keeps_links(admin):
    g = admin.post("/api/groups", json={"name": "HQ"}).json()
    person = admin.post("/api/people", json={"employee_no": "E9", "name": "Bo", "group_ids": [g["id"]]}).json()
    assert person["group_ids"] == [g["id"]]
    p = mk_project(admin)
    t = mk_task(admin, p["id"], name="T", assignee_id=person["id"], duration_days=1)
    r = admin.patch(f"/api/people/{person['id']}", json={"employee_no": "E10", "name": "Bo Renamed"})
    assert r.json()["employee_no"] == "E10" and r.json()["name"] == "Bo Renamed"
    assert admin.get(f"/api/tasks/{t['id']}").json()["assignee_id"] == person["id"]
    other = admin.post("/api/people", json={"employee_no": "E11", "name": "Cy"}).json()
    r = admin.patch(f"/api/people/{other['id']}", json={"employee_no": "E10"})
    assert r.status_code == 409
    assert admin.post("/api/people", json={"employee_no": "E10", "name": "Dup"}).status_code == 409
    assert admin.delete(f"/api/people/{person['id']}").status_code == 204
    assert admin.get(f"/api/tasks/{t['id']}").json()["assignee_id"] is None


def test_schedule_summary_and_workload(admin):
    person = admin.post("/api/people", json={"employee_no": "E1", "name": "Ann"}).json()
    p = mk_project(admin)
    mk_task(admin, p["id"], name="T1", assignee_id=person["id"], duration_days=5)
    mk_task(admin, p["id"], name="T2", assignee_id=person["id"], duration_days=2, allocation_pct=50)
    r = admin.get(f"/api/people/{person['id']}/schedule", params={"from": "2026-01-05", "to": "2026-01-11"})
    days = r.json()["days"]
    assert len(days) == 7
    mon = days[0]
    assert mon["capacity"] == 1 and mon["load"] == 1.5 and mon["overloaded"] is True
    assert {x["name"] for x in mon["tasks"]} == {"T1", "T2"}
    assert days[5]["weekly_off"] is True and days[5]["load"] == 0
    w = admin.get("/api/workload", params={"from": "2026-01-05", "to": "2026-01-06"}).json()
    assert w["people"][0]["days"]["2026-01-05"] == {"capacity": 1.0, "load": 1.5}
    s = admin.get(f"/api/people/{person['id']}/summary").json()
    assert s["person"]["id"] == person["id"]
    assert "leave_balance" in s and "overdue" in s


# --------------------------------------------------------- groups/holidays
def test_groups_holidays_and_import(admin):
    g = admin.post("/api/groups", json={"name": "Gulf", "weekly_off": [4, 5]}).json()
    person = admin.post("/api/people", json={"employee_no": "E1", "name": "Ann"}).json()
    r = admin.post(f"/api/groups/{g['id']}/members", json={"person_ids": [person["id"]]})
    assert r.json()["member_ids"] == [person["id"]]
    p = mk_project(admin)
    t = mk_task(admin, p["id"], name="T", assignee_id=person["id"], duration_days=5)
    # Fri+Sat off: Mon..Thu + Sun = 5 days
    assert admin.get(f"/api/tasks/{t['id']}").json()["computed_end"] == "2026-01-11"
    h = admin.post("/api/holidays", json={"date": "2026-01-06", "name": "Fest", "group_id": g["id"]})
    assert h.status_code == 201
    assert admin.get(f"/api/tasks/{t['id']}").json()["computed_end"] == "2026-01-12"
    csv_data = b"date,name\n2026-03-01,Spring Day\n2026-01-06,Dup\n"
    r = admin.post("/api/holidays/import", data={"group_id": str(g["id"])},
                   files={"file": ("h.csv", csv_data, "text/csv")})
    assert r.status_code == 200 and r.json()["created"] == 1 and r.json()["skipped"] == 1
    ics = (
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20260401\r\n"
        "DTEND;VALUE=DATE:20260403\r\nSUMMARY:Two day\r\n  break\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    ).encode()
    r = admin.post("/api/holidays/import", data={"group_id": str(g["id"])},
                   files={"file": ("h.ics", ics, "text/calendar")})
    assert r.json()["created"] == 2
    assert [x["name"] for x in r.json()["holidays"]] == ["Two day break", "Two day break"]
    hol = admin.get("/api/holidays", params={"group_id": g["id"], "year": 2026}).json()
    assert len(hol) == 4
    bad = admin.post("/api/holidays/import", data={"group_id": str(g["id"])},
                     files={"file": ("h.csv", b"date,name\nnot-a-date,x\n2026-01-01,y\n", "text/csv")})
    assert bad.status_code == 400
    assert admin.delete(f"/api/holidays/{h.json()['id']}").status_code == 204
    assert admin.get(f"/api/tasks/{t['id']}").json()["computed_end"] == "2026-01-11"


# ---------------------------------------------------------- leave & loans
def test_leave_rules_and_balances(admin):
    lt = admin.post("/api/leave-types", json={"name": "Annual", "annual_quota_days": 20}).json()
    person = admin.post("/api/people", json={"employee_no": "E1", "name": "Ann"}).json()
    bad = admin.post("/api/leave", json={"person_id": person["id"], "leave_type_id": lt["id"],
                                         "start_date": "2026-01-05", "end_date": "2026-01-06", "half_day": "first"})
    assert bad.status_code == 422
    r = admin.post("/api/leave", json={"person_id": person["id"], "leave_type_id": lt["id"],
                                       "start_date": "2026-01-05", "end_date": "2026-01-11"})
    assert r.json()["days"] == 5
    admin.put("/api/leave-quotas", json={"person_id": person["id"], "leave_type_id": lt["id"],
                                         "year": 2026, "quota_days": 25})
    bal = admin.get("/api/leave/balances", params={"year": 2026}).json()
    row = next(b for b in bal if b["person_id"] == person["id"])
    assert row == {**row, "quota": 25, "used": 5, "remaining": 20}
    lst = admin.get("/api/leave", params={"person_id": person["id"], "from": "2026-01-10", "to": "2026-01-20"}).json()
    assert len(lst) == 1
    assert admin.patch(f"/api/leave/{r.json()['id']}", json={"half_day": "first"}).status_code == 422


def test_loans_affect_schedule_and_summary(admin):
    person = admin.post("/api/people", json={"employee_no": "E1", "name": "Ann"}).json()
    p = mk_project(admin)
    t = mk_task(admin, p["id"], name="T", assignee_id=person["id"], duration_days=5)
    r = admin.post("/api/loans", json={"person_id": person["id"], "start_date": "2026-01-05",
                                       "end_date": "2026-01-09", "allocation_pct": 50, "destination_label": "Ext"})
    assert r.status_code == 201
    assert admin.get(f"/api/tasks/{t['id']}").json()["computed_end"] == "2026-01-14"
    s = admin.get("/api/loans/summary", params={"from": "2026-01-01", "to": "2026-01-31"}).json()
    assert s["total_days"] == 2.5
    assert s["per_person"][0]["days"] == 2.5
    assert s["per_destination"][0]["name"] == "Ext"
    assert s["per_project"][0]["project_id"] == p["id"] and s["per_project"][0]["days"] == 2.5
    assert admin.post("/api/loans", json={"person_id": person["id"], "start_date": "2026-01-05",
                                          "end_date": "2026-01-09"}).status_code == 422
    admin.delete(f"/api/loans/{r.json()['id']}")
    assert admin.get(f"/api/tasks/{t['id']}").json()["computed_end"] == "2026-01-09"


# --------------------------------------------------------------- progress
def test_progress_batch_and_week(admin):
    p = mk_project(admin)
    par = mk_task(admin, p["id"], name="Par")
    a = mk_task(admin, p["id"], name="A", parent_id=par["id"], duration_days=2)
    b = mk_task(admin, p["id"], name="B", parent_id=par["id"], duration_days=6)
    r = admin.put("/api/progress", json=[
        {"task_id": a["id"], "week_start": "2026-01-05", "percent_complete": 50},
        {"task_id": b["id"], "week_start": "2026-01-07", "delta": 25, "note": "go"},
    ])
    assert r.status_code == 200, r.text
    logs = r.json()["logs"]
    assert logs[1]["week_start"] == "2026-01-05" and logs[1]["delta_entered"] == 25
    r = admin.put("/api/progress", json=[{"task_id": a["id"], "week_start": "2026-01-12", "delta": 60}])
    assert r.json()["logs"][0]["percent_complete"] == 100
    assert r.json()["tasks"][0]["status"] == "done"
    par_row = next(t for t in admin.get(f"/api/projects/{p['id']}/tasks").json() if t["name"] == "Par")
    assert par_row["percent"] == pytest.approx((100 * 2 + 25 * 6) / 8, abs=0.01)
    bad = admin.put("/api/progress", json=[{"task_id": par["id"], "week_start": "2026-01-05", "percent_complete": 1}])
    assert bad.status_code == 400
    assert admin.put("/api/progress", json=[{"task_id": a["id"], "week_start": "2026-01-05"}]).status_code == 422
    wk = admin.get("/api/progress/week", params={"week_start": "2026-01-07"}).json()
    assert wk["week_start"] == "2026-01-05"
    rows = {r["name"]: r for r in wk["tasks"]}
    assert set(rows) == {"A", "B"}
    assert rows["B"]["this_week"]["percent_complete"] == 25
    assert rows["A"]["path"] == ["Par"]
    hist = admin.get(f"/api/tasks/{a['id']}/progress-history").json()
    assert [h["percent_complete"] for h in hist] == [50, 100]


# ------------------------------------------------- reports/search/settings
def test_reports_export_search_settings(admin):
    today = date.today()
    start = (today - timedelta(days=today.weekday() + 14)).isoformat()
    p = mk_project(admin, start_date=start, target_end_date=(today + timedelta(days=30)).isoformat())
    a = mk_task(admin, p["id"], name="Alpha", duration_days=5)
    mk_task(admin, p["id"], name="Gate", is_milestone=True)
    admin.put("/api/progress", json=[{"task_id": a["id"], "week_start": start, "percent_complete": 40}])
    rep = admin.get(f"/api/reports/project/{p['id']}").json()
    for key in ("percent", "planned_percent", "variance", "health", "burnup", "late_tasks", "at_risk",
                "per_person", "milestones", "days_to_target"):
        assert key in rep
    assert rep["planned_percent"] == 100 and rep["health"] == "late"
    assert rep["burnup"][0]["actual"] is not None
    assert len(rep["milestones"]) == 1
    port = admin.get("/api/reports/portfolio").json()
    assert port["projects"][0]["project_id"] == p["id"]
    x = admin.get(f"/api/reports/project/{p['id']}/export.xlsx")
    assert x.status_code == 200 and x.content[:2] == b"PK"
    s = admin.get("/api/search", params={"q": "alp"}).json()
    assert s["tasks"][0]["name"] == "Alpha"
    st = admin.get("/api/settings").json()
    assert st["theme_default"] == "midnight" and st["week_start"] == 1 and st["default_weekly_off"] == [5, 6]
    r = admin.put("/api/settings", json={"theme_default": "dusk", "company_name": "Acme"})
    assert r.json()["theme_default"] == "dusk"
    assert "_secret_key" not in admin.get("/api/settings").json()
    assert admin.put("/api/settings", json={"_secret_key": "x"}).status_code == 400


def test_default_weekly_off_setting_reschedules(admin):
    p = mk_project(admin, start_date=MON)
    t = mk_task(admin, p["id"], name="Unassigned", duration_days=6)  # Mon..Mon with Sat/Sun off
    rows = admin.get(f"/api/projects/{p['id']}/tasks").json()
    assert rows[0]["computed_end"] == "2026-01-12"
    admin.put("/api/settings", json={"default_weekly_off": [6]})  # only Sunday off
    rows = admin.get(f"/api/projects/{p['id']}/tasks").json()
    assert rows[0]["id"] == t["id"] and rows[0]["computed_end"] == "2026-01-10"


def test_seed_demo_loads(admin, db):
    from app import models as m
    from app.seed import seed_demo

    seed_demo(db)
    assert db.query(m.Project).count() == 2
    assert db.query(m.Person).count() == 8
    assert db.query(m.CalendarGroup).count() == 2
    assert db.query(m.Task).count() >= 38
    assert db.query(m.Loan).count() >= 1
    weeks = {lg.week_start for lg in db.query(m.ProgressLog)}
    assert len(weeks) >= 5
    assert db.query(m.Leave).filter(m.Leave.half_day != "none").count() >= 1
    depth3 = [t for t in admin.get("/api/projects/1/tasks").json() if t["depth"] == 2]
    assert depth3
    assert all(t["computed_start"] for t in admin.get("/api/projects/1/tasks").json())
    # demo reset endpoint keeps the admin login working
    assert admin.post("/api/settings/reset-demo").status_code == 200
    assert admin.get("/api/auth/me").json()["is_admin"] is True


def test_backup_restore_file_db(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from app import db as dbmod
    from app.auth import set_admin_password
    from app.main import create_app

    dbfile = tmp_path / "pf.db"
    dbmod.init_engine(f"sqlite:///{dbfile}")
    dbmod.create_all()
    s = dbmod.get_session()
    set_admin_password(s, "pw")
    s.close()
    with TestClient(create_app(serve_frontend=False)) as c:
        assert c.get("/api/settings/backup").status_code == 401
        c.post("/api/auth/login", json={"password": "pw"})
        mk_project(c, name="Keep")
        r = c.get("/api/settings/backup")
        assert r.status_code == 200 and r.content.startswith(b"SQLite format 3")
        backup = r.content
        mk_project(c, name="Discard")
        assert len(c.get("/api/projects").json()) == 2
        bad = c.post("/api/settings/restore", files={"file": ("x.db", b"nope", "application/octet-stream")})
        assert bad.status_code == 400
        r = c.post("/api/settings/restore", files={"file": ("b.db", backup, "application/octet-stream")})
        assert r.status_code == 200
        assert [p["name"] for p in c.get("/api/projects").json()] == ["Keep"]
    assert sorted(x.name for x in tmp_path.iterdir()) == ["pf.db", "pf.pre-restore.db"]


def test_serves_frontend_spa(tmp_path, monkeypatch, db):
    from fastapi.testclient import TestClient

    import app.main as main

    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>pf</html>")
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    monkeypatch.setattr(main, "FRONTEND_DIST", tmp_path)
    with TestClient(main.create_app()) as c:
        assert c.get("/").text == "<html>pf</html>"
        assert c.get("/projects/1/gantt").text == "<html>pf</html>"
        assert c.get("/assets/app.js").text == "console.log(1)"
        assert c.get("/favicon.svg").text == "<svg/>"
        assert c.get("/api/nope").status_code == 404
        assert c.get("/api/health").json() == {"ok": True}


def test_null_free_text_fields_accepted(admin):
    """The UI sends `null` for empty optional text fields."""
    p = mk_project(admin, description=None)
    assert p["description"] == ""
    t = mk_task(admin, p["id"], description=None, duration_days=1)
    r = admin.patch(f"/api/tasks/{t['id']}", json={"description": None})
    assert r.status_code == 200 and r.json()["description"] == ""
    r = admin.post("/api/people", json={"employee_no": "N1", "name": "Nil", "role_title": None})
    assert r.status_code == 201, r.text
    r = admin.patch(f"/api/projects/{p['id']}", json={"description": None})
    assert r.status_code == 200 and r.json()["description"] == ""
