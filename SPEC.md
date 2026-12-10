# PathFinder — Build Spec (the contract every workstream follows)

PathFinder is a local, multi-project planner and tracker: nested tasks, dependencies,
auto-scheduling around holidays/leave/capacity, people workload, leave and loan tracking,
weekly progress logging, Gantt timelines and reports. Runs on a laptop with `python run.py`.

> If anything here is ambiguous, pick the simplest option, document it in `DECISIONS.md`,
> and do NOT change the contracts in sections 3–5 without noting it in `DECISIONS.md`.

---

## 1. Stack

| Layer | Choice |
|---|---|
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2.0 (ORM), SQLite (`data/pathfinder.db`), Pydantic v2, Alembic optional |
| Auth | single admin; bcrypt (passlib) password hash; signed HTTP-only cookie session (itsdangerous), 30-day "remember me" |
| Frontend | React 18 + TypeScript + Vite, Tailwind CSS (themes via CSS variables), React Router, TanStack Query, Zustand (UI state), ECharts (charts), custom SVG Gantt, date-fns, lucide-react icons, framer-motion (subtle motion), cmdk (Ctrl+K palette) |
| Exports | PDF via WeasyPrint *or* browser print stylesheet (choose print stylesheet first — zero native deps); Excel via openpyxl |
| Tests | pytest (backend), vitest (frontend utils) |

The built frontend (`frontend/dist`) is committed or built by `run.py` and **served by FastAPI** as static files, so end users only need Python.
`run.py`: creates venv-free setup check, creates DB if missing, prompts once for admin password on first run, starts uvicorn on `127.0.0.1:5000` (flag `--lan` binds `0.0.0.0`), opens the browser.

## 2. Repository layout

```
pathfinder/
  run.py
  requirements.txt
  SPEC.md  DECISIONS.md  README.md
  backend/
    app/
      main.py            # FastAPI app, static mount, routers
      db.py              # engine/session
      models.py          # SQLAlchemy models (section 3)
      schemas.py         # Pydantic models
      auth.py
      routers/           # one file per resource: projects, tasks, people, groups, leave, loans, progress, reports, settings, auth, search
      services/
        calendar.py      # working-day + capacity resolution per person
        scheduler.py     # auto-scheduling engine (section 4)
        rollup.py        # parent dates / % rollups
        reports.py
      seed.py            # demo data (2 projects, 8 people, 2 groups, holidays, leave, loans)
    tests/
  frontend/
    src/
      api/               # typed client: one module per router, types in api/types.ts
      components/ui/     # Button, Card, Badge, Avatar, Modal, Drawer, Tabs, Table, Input, Select, DatePicker, ProgressRing, ProgressBar, EmptyState, Toast, Tooltip, Skeleton
      components/        # shared composite components
      features/
        dashboard/ projects/ gantt/ tasks/ people/ calendars/ leave/ loans/ weekly/ reports/ settings/
      layout/            # AppShell, Sidebar, Topbar, CommandPalette
      theme/             # themes.ts, ThemeProvider
      lib/               # dates, format, permissions hook
    public/logo.svg favicon.svg
```

## 3. Data model (SQLite via SQLAlchemy)

All tables have `id INTEGER PK`, `created_at`, `updated_at`. Dates are ISO `YYYY-MM-DD`.

- **Project**: name, code (short, e.g. "PF"), description, color, start_date, target_end_date (nullable), status (`planning|active|on_hold|done|archived`).
- **Person**: employee_no (string, unique, editable), name (editable), email (nullable), role_title, color, avatar_initials (derived), active (bool), daily_hours (default 8).
  *Internal `id` is the only foreign key used anywhere — renaming or renumbering never breaks links.*
- **CalendarGroup**: name, color, description, weekly_off (JSON list of weekday ints, Mon=0; default `[5,6]`).
- **PersonGroup**: person_id, group_id (many-to-many).
- **Holiday**: date, name, group_id (holiday applies to everyone in that group).
- **LeaveType**: name, color, annual_quota_days (default quota), paid (bool).
- **LeaveQuota**: person_id, leave_type_id, year, quota_days (override per person per year).
- **Leave**: person_id, leave_type_id, start_date, end_date, half_day (`none|first|second` — only valid when start==end), note.
- **Loan** ("person lent elsewhere"): person_id, start_date, end_date, allocation_pct (1–100), destination_project_id (nullable, an internal project) OR destination_label (free text external), reason.
- **Task**: project_id, parent_id (nullable, self-FK, unlimited depth), name, description, sort_order, assignee_id (nullable → inherits from nearest ancestor with assignee; root without assignee = "Unassigned"), allocation_pct (default 100; share of assignee's day), duration_days (working days of effort at 100%; required for leaf tasks unless both dates pinned), pinned_start (nullable), pinned_end (nullable), weight (nullable → defaults to duration_days), is_milestone (bool, duration 0), sequential_children (bool), status (`not_started|in_progress|blocked|done`), priority (`low|med|high|critical`), color (nullable).
  - Computed & cached (written by scheduler): `computed_start`, `computed_end`, `is_critical`, `slack_days`, `conflict` (text, nullable).
- **Dependency**: predecessor_id, successor_id, type (`FS|SS`), lag_days (int, may be negative). Same project only for v1. Must reject cycles (409 with the cycle path).
- **ProgressLog**: task_id, week_start (Monday date), percent_complete (cumulative 0–100, stored always), delta_entered (nullable — set when user entered "+X"), note, logged_at. One row per (task, week) — upsert. Leaf tasks only; parents are rolled up.
- **Setting**: key, value (JSON) — theme default, week_start, date_format, hours_per_day, company_name, company_logo, etc.
- **AdminCredential**: password_hash (single row).

## 4. Scheduling & calculation rules (backend `services/`)

**Person availability on date d** (`calendar.py`):
`capacity(p,d)` = 0 if d is a weekly-off for ANY of p's groups (union) or a holiday in ANY of p's groups or p is on full-day leave; 0.5 for half-day leave; else 1.0. Then subtract loans: `capacity *= (1 - sum(active loan allocation_pct)/100)`, floored at 0. If person has no groups, weekly_off defaults to Sat/Sun.

**Auto-scheduling** (`scheduler.py`), run per project after any mutation affecting dates:
1. Topologically sort tasks by dependencies (cycle → error). Parents with `sequential_children` imply FS(lag 0) between consecutive children by sort_order (virtual edges, not stored).
2. Earliest start of a task = max over predecessors of: FS → next working day (for this task's assignee) after `pred.end + lag`; SS → `pred.start + lag` working days. Also ≥ project.start_date. Also ≥ earliest start of parent's constraints (a child inherits its parent's predecessors).
3. If `pinned_start` set: use it; if it's earlier than the dependency-derived earliest start, keep pinned but set `conflict`.
4. End: consume `duration_days` of effort from start, where each day contributes `capacity(assignee,d) * allocation_pct/100`. A day with 0 contribution is skipped. If `pinned_end` set, use it (conflict if impossible). Unassigned tasks use default calendar (Sat/Sun off, global holidays = none).
5. Parent dates = min child start / max child end (parents never hold own duration if they have children).
6. Critical path: backward pass on project; `slack_days` in working days; `is_critical` when slack ≤ 0.
7. Milestones: zero duration, start=end.

**Progress**:
- Leaf % = latest ProgressLog.percent_complete (0 if none). Entering "+X" for week W = previous cumulative (latest log before W) + X, clamped to 100. Status auto → `in_progress` when 0<%<100, `done` at 100 (admin can override).
- Parent/project % = Σ(child% × weight) / Σ(weight), weight default = duration_days (milestones weight 0).
- **Planned %** at date D for a leaf = working days elapsed in [start, D] / total working days in [start,end]; rolled up the same way. **Schedule variance** = actual − planned (percentage points). Health: on_track (≥ −5), at_risk (−5 to −15), late (< −15 or past computed_end and <100%).
- Historical project % per week (for burn-up charts) is reconstructed from ProgressLog rows.

**Workload**: for person p, date d: `load(p,d)` = Σ over their scheduled leaf tasks covering d of allocation_pct/100; compare with `capacity(p,d)`. Overloaded when load > capacity + 0.01.

## 5. REST API (prefix `/api`, JSON, snake_case)

Read endpoints: open to everyone. Mutations: require admin cookie → else 401. Errors: `{ "detail": str, "code": str }`.

```
POST /auth/login {password, remember:bool}   POST /auth/logout   GET /auth/me -> {is_admin}
POST /auth/change-password {old,new}

GET/POST /projects            GET/PATCH/DELETE /projects/{id}
GET  /projects/{id}/tasks     -> flat list incl. computed fields, depth, effective_assignee_id, percent, planned_percent
GET  /projects/{id}/gantt     -> {tasks[], dependencies[], range:{start,end}, critical_ids[]}
POST /projects/{id}/reschedule
POST /tasks   PATCH/DELETE /tasks/{id}   POST /tasks/{id}/move {parent_id, sort_order}
POST /dependencies  DELETE /dependencies/{id}

GET/POST /people   GET/PATCH/DELETE /people/{id}
GET /people/{id}/schedule?from=&to=  -> per-day: capacity, load, tasks[{task_id, project_id, name, allocation}], leave, holiday, loans
GET /people/{id}/summary            -> active tasks, upcoming, overdue, leave balance, loans
GET /workload?from=&to=             -> matrix person × day {capacity, load}

GET/POST /groups  PATCH/DELETE /groups/{id}  POST /groups/{id}/members {person_ids}
GET/POST /holidays?group_id=&year=   DELETE /holidays/{id}   POST /holidays/import (CSV or .ics upload)

GET/POST /leave-types  PATCH/DELETE /leave-types/{id}
GET/POST /leave?person_id=&from=&to=  PATCH/DELETE /leave/{id}
GET /leave/balances?year=   -> per person per type: quota, used, remaining
PUT /leave-quotas {person_id, leave_type_id, year, quota_days}

GET/POST /loans?person_id=&from=&to=  PATCH/DELETE /loans/{id}
GET /loans/summary?from=&to=  -> days lost per project, per person

GET /progress/week?week_start=  -> all leaf tasks active that week, with current %, last log
PUT /progress  [{task_id, week_start, percent_complete? | delta?, note?}]   (batch)
GET /tasks/{id}/progress-history

GET /reports/portfolio
GET /reports/project/{id}   -> percent, planned_percent, variance, health, burnup[{week, actual, planned}], late_tasks, at_risk, per_person, milestones
GET /reports/project/{id}/export.xlsx
GET /search?q=   -> projects, tasks, people
GET/PUT /settings
```

## 6. UI / UX

**Brand**: name "PathFinder". Logo = compass needle whose tail becomes a dotted route path ending in a waypoint dot; SVG, uses `currentColor` + accent var so it recolors per theme. Provide `logo.svg` (mark), `logo-wordmark.svg`, `favicon.svg`.

**Themes** (CSS variables on `[data-theme]`; tokens: `--bg, --surface, --surface-2, --border, --text, --text-muted, --accent, --accent-2, --success, --warning, --danger, --info, --gantt-grid, --weekend, --holiday`):
`midnight` (default: navy #0B1220 bg, teal accent #2DD4BF, amber accent-2 #F59E0B), `daylight` (white/slate, blue #2563EB), `forest` (dark green #0F1A14, gold #E0B252), `dusk` (deep purple #1A1028, coral #FB7185, violet gradients), `contrast` (black/white/yellow, WCAG AAA), plus `system` (follows OS between midnight/daylight).
Settings: theme, accent override (color picker), density (`comfortable|compact`), font scale (90–120%), week start, date format, reduce motion. Persisted in localStorage + server Setting for defaults.

**Layout**: collapsible left Sidebar (Dashboard, Projects, People, Weekly Update, Calendars, Leave, Loans, Reports, Settings), Topbar with breadcrumbs, Ctrl+K command palette, theme toggle, admin lock/unlock icon. View-only users see no edit controls (use a `useCan()` hook). Toasts for saves. Skeleton loaders. Empty states with illustration + CTA. Fully keyboard accessible.

**Screens**
1. **Dashboard** — project cards (progress ring, health pill, next milestone, avatars), portfolio KPIs, "this week" panel, overloaded people alert, upcoming leave strip.
2. **Project** — tabs: *Plan* (tree table: indent, expand/collapse, inline edit, drag to reorder/re-parent, assignee chips with inherited shown muted), *Timeline* (Gantt), *Board* (kanban by status), *Report*.
3. **Gantt** (custom SVG/HTML, virtualized rows): zoom day/week/month/quarter, today line, weekend + holiday shading, bars with progress fill, parent summary bars, milestone diamonds, FS/SS dependency arrows (curved, highlighted on hover), critical path toggle (red), drag to move/resize (admin; writes pinned dates), drag between bars to create dependency, conflict badges, hover card.
4. **People** list + **Person page**: header (name, employee no, groups, rename inline), tabs *Week* (7-day grid: tasks × days with allocation chips, day capacity bar, holidays/leave shaded, prev/next week), *Timeline* (personal Gantt across projects), *Workload* (heatmap calendar), *Leave* (balance donuts per type + history), *Loans*.
5. **Team workload** — people × days heatmap (capacity vs load), filter by group/project.
6. **Calendars** — groups list; year view per group, click days to toggle holiday (name popover), weekly-off toggles, members manager, import CSV/.ics.
7. **Leave tracker** — team calendar (month), balances table, add leave modal (type, range, half-day), quota editing.
8. **Loans tracker** — timeline of loans per person, summary "capacity lost per project".
9. **Weekly Update** — week picker; list grouped by project of active leaf tasks; per row: current % slider + numeric box with mode toggle `= absolute | + delta`, note, quick "done" button; batch save; shows planned % hint.
10. **Reports** — portfolio + per project: KPI tiles (actual %, planned %, variance, health, days to target), burn-up chart (actual vs planned), progress by phase (bar), per-person contribution, late/at-risk list, milestone list, leave/loan impact. Print stylesheet for PDF; Excel export.
11. **Settings** — appearance, calendar defaults, leave types, admin password, backup (download/upload DB), demo data reset.

## 7. Workstreams & branches

| # | Branch | Owns (only edit these paths) | Depends on |
|---|---|---|---|
| A | `ws/backend` | `backend/**`, `run.py`, `requirements.txt` | — |
| B | `ws/frontend-core` | `frontend/` scaffold, `src/api`, `src/components/ui`, `src/layout`, `src/theme`, `src/lib`, `src/features/settings`, logo/favicon | — |
| C | `ws/frontend-projects` | `src/features/{dashboard,projects,gantt,tasks}` | B merged |
| D | `ws/frontend-people` | `src/features/{people,calendars,leave,loans,weekly}` | B merged |
| E | `ws/frontend-reports` | `src/features/reports`, workload heatmap | B merged |
| F | `main` | integration, routes wiring, e2e smoke test, README | A–E |

Frontend workstreams code against section 5's types. Until A is merged, use the mock layer in `src/api/mock/` (B provides it, toggled by `VITE_USE_MOCK=1`).
Commit early and often; keep PRs scoped to owned paths. Route registration: each feature exports `routes.tsx`; B's `AppShell` imports them from `src/features/index.ts` (B creates stubs).
