# Decisions

Record any deviation from SPEC.md here (date, workstream, decision, why).

## 2026-12-10 — Workstream A (backend, `ws/backend`)

**Layout / tooling**
- Repo root *is* the `pathfinder/` folder of SPEC §2 (`backend/app`, `run.py`, `requirements.txt` at root). Backend package is imported as `app` with `backend/` on `sys.path` (`run.py` and `backend/tests/conftest.py` set this up). Run tests with `python -m pytest backend`.
- Password hashing uses the `bcrypt` package directly instead of `passlib` — passlib is unmaintained and breaks with bcrypt ≥ 4.1/5. Same algorithm (bcrypt), no behaviour change.
- The cookie-signing secret is generated on first use and stored in the `Setting` table under the hidden key `_secret_key` (keys starting with `_` are never returned by or writable through `/settings`). Sessions embed a fingerprint of the password hash, so changing the password logs out every other session. Non-"remember me" logins get a browser-session cookie whose token is valid ≤ 12 h; "remember me" = 30-day cookie.
- No admin password yet → `POST /auth/login` returns 409 `no_admin`. `run.py` asks once (or reads `PATHFINDER_ADMIN_PASSWORD`); `python run.py --reset-password` resets it.
- DB location: `data/pathfinder.db`, overridable with `PATHFINDER_DATA_DIR` or a full `PATHFINDER_DB_URL`. Tables are created with `create_all` (no Alembic yet). Workstream F should add `/data/` to the root `.gitignore` (outside A's owned paths).
- `python-multipart` added to requirements (needed for file uploads).

**Scheduling interpretations (SPEC §4)**
- "Working day" for a person = `capacity(p, d) > 0` (so a 100 % loan day or full leave day is skipped like a weekend).
- Lags are in **working days of the successor's effective assignee** for both FS and SS. FS: start = next working day after (`pred.end` moved by `lag` working days); SS: start = `pred.start` moved by `lag` working days, rolled forward to a working day. Negative lags move backwards.
- Children inherit **all** of a parent's effective predecessors, including the virtual FS(0) edge of a `sequential_children` parent. Dependencies between a task and its own ancestor/descendant are rejected (400); anything that would loop via hierarchy/inheritance is reported as a cycle (409, `code: "cycle"`, `cycle: [ids…]` with first == last, plus `cycle_names`).
- A non-milestone leaf with no `duration_days` and not both dates pinned: the API defaults `duration_days` to 1 on create; the engine treats a missing duration as 1 day and sets `conflict`.
- `pinned_end` conflicts when it is before the start or when the effort available in [start, pinned_end] is less than `duration_days`. `allocation_pct` 0 is rejected by the API (must be > 0).
- Critical path: backward pass using the same working-day calendars; every task is also bounded by the project end; parent `slack_days` = min of its children.
- Rescheduling runs automatically after every mutation that can move dates (tasks, dependencies, project start, people/groups membership, holidays, leave, loans). `POST /projects/{id}/reschedule` forces it.

**Progress / rollups**
- Parent weight default = explicit `weight`, else the sum of its children's weights (leaf default = `duration_days`, milestones 0). If all weights in a group are 0 the plain average is used.
- Entering progress for a mid-week date is normalised to that week's Monday. A "+X" entry is relative to the latest log *before* that week; re-entering the same week replaces the row (upsert). Auto-status only fires on progress entries (`in_progress` at 0<%<100, `done` at 100, back to `not_started` from those at 0); `blocked` and manual PATCHes are left alone otherwise.
- `GET /progress/week` also includes unfinished leaves whose computed end is before the week (overdue), so they can still be updated.
- Health uses the SPEC thresholds; variance of exactly −5 is `on_track`, exactly −15 is `at_risk`.

**Workload**
- `load(p, d)` = Σ allocation of the person's leaf tasks (by *effective* assignee, non-archived projects, milestones excluded) covering d, counted only on days where `capacity(p, d) > 0` — weekends/holidays/full leave never show as overload. A 100 % task on a 50 % loan day therefore shows as overloaded (intentional: the person is double-booked).

**API additions (no existing contract changed)**
- Extra fields on responses: `ProjectOut` adds `computed_start/end, percent, planned_percent, variance, health, task_count, leaf_count, done_count, conflict_count, people_ids, next_milestone`; `TaskOut` adds `wbs, has_children, effective_weight`; gantt adds `holidays[]`; person `group_ids`; group `member_ids`; leave `days`.
- Extra endpoints: `GET /tasks/{id}`, `GET /tasks/{id}/dependencies`, `GET /groups/{id}`, `GET /leave/{id}`, `GET /loans/{id}`, `GET /leave-quotas?year=&person_id=`, `GET /health`, `GET /docs` (OpenAPI UI at `/api/docs`).
- Settings feature support (SPEC §6.11): `GET /settings/backup` (admin; SQLite copy), `POST /settings/restore` (multipart `file`; previous DB kept as `*.pre-restore.db`), `POST /settings/reset-demo` (wipes planning data and loads the seed; keeps admin password & settings).
- `POST /holidays/import`: multipart with `group_id` (form field) and `file` (`.csv` with `date,name` columns — header optional, ISO or `dd/mm/yyyy` — or `.ics`; multi-day all-day events are expanded). Existing dates for the group are skipped.
- `GET /workload` also accepts optional `group_id` and `project_id` filters; `GET /people/{id}/schedule` and `/workload` default to the current week / 4 weeks when `from`/`to` are omitted (max 800 days).
- `GET /loans/summary` returns `{from, to, total_days, per_person[], per_destination[], per_project[]}` where `per_project` is capacity lost by the *source* projects the lent person was scheduled on.
- 422 validation errors keep the `{detail: str, code: "validation_error"}` shape and add an `errors[]` array.
