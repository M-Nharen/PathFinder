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

## 2026-12-10 — Workstream B (frontend core)

- **Versions**: React 18, React Router 6 (data router, `createBrowserRouter`), Vite 6, Tailwind 3.4, TanStack Query 5, Zustand 5, ECharts 5 (tree-shaken `echarts/core`, SVG renderer), framer-motion 11, cmdk 1, date-fns 4.
- **Theme tokens are `R G B` triplets** (e.g. `--accent: 45 212 191`) rather than hex, so Tailwind can apply alpha (`bg-accent/20`). Use `rgb(var(--accent))` in raw CSS/SVG. Token names match SPEC §6; two extras: `--accent-fg` (readable text on accent) and `--bg-glow` (decorative gradient). `cssVar()` / `useChartTheme()` in `src/theme` expose them to JS/ECharts.
- **Appearance prefs** (theme, accent override, density, font scale, reduce motion) live in localStorage (`pf-appearance`). Admins can push the theme as the workspace default via `PUT /settings {theme_default}`; a device with no saved preference adopts it on first load.
- **Settings keys** used by the UI (`GET/PUT /settings`): `theme_default`, `week_start` (0=Sun, 1=Mon), `date_format` (date-fns pattern: `d MMM yyyy` | `yyyy-MM-dd` | `dd/MM/yyyy` | `MM/dd/yyyy`), `hours_per_day`, `company_name`, `company_logo`, `default_weekly_off` (Mon=0 ints).
- **Endpoints added beyond SPEC §5** (needed for Settings → Backup & data; backend A please implement, admin-only):
  `GET /settings/backup` (download the SQLite file), `POST /settings/restore` (multipart `file`), `POST /settings/reset-demo`.
- **Response extras the client types expect** (all optional / additive — see `src/api/types.ts`):
  `Project` list/detail may include `percent, planned_percent, health, computed_end, task_count, member_ids, next_milestone`;
  `Person.group_ids`, `CalendarGroup.member_ids`; `TaskRow.has_children`; `Leave.days`; `GanttResponse.holidays`.
  Shapes for `/people/{id}/schedule`, `/people/{id}/summary`, `/workload`, `/leave/balances`, `/loans/summary`, `/progress/week`, `/reports/*` are defined in `types.ts`; the mock layer implements them exactly, so backend A and the mock should agree on that file.
- **Holiday import** sends multipart `file` + `group_id` (also as a query param).
- **Password reset hint**: Settings → Admin password mentions `python run.py --reset-password`; backend A/F should provide that flag (or update the text).
- **Mock layer** (`VITE_USE_MOCK=1`, `npm run dev:mock`): in-browser port of SPEC §4 (capacity, FS/SS+lag, sequential children, pinned conflicts, allocation, critical path approximation, rollups, burn-up). State persists in localStorage (`pf-mock-db-v1`); mock admin password is `admin`. Not bundled in production builds unless the flag is set.
- **Routing**: features export `routes: RouteObject[]` from `features/<name>/routes.tsx`; breadcrumbs come from `handle.crumb` (string or `(params) => string`), with `useCrumb(label)` to show a runtime name. Team workload stub lives at `/reports/workload` (E). Task deep links use `/projects/:id?task=:taskId` (C).
- **`frontend/dist` is git-ignored** on this branch; workstream F removes the ignore line when committing the build.

## 2026-12-10 — Workstream C (dashboard, projects, gantt, tasks)

**Routing**
- Project tabs are path segments: `/projects/:id` (Plan), `/projects/:id/timeline`, `/projects/:id/board`, `/projects/:id/report`.
  `?task=<id>` opens the task drawer on any tab (matches B's command-palette deep links).
- The Gantt has no route of its own; `features/gantt/index.ts` exports a reusable `<Gantt>` (generic `GanttRow[]` input)
  so the person page (D) can render a personal cross-project timeline with it.

**API shape tolerance** (backend A vs `api/types.ts` / mock from B — not changed here, F should reconcile)
- `Project`: backend sends `people_ids` and `next_milestone.id`; types/mock use `member_ids` and `next_milestone.task_id`.
  `viewProject()` in `projects/hooks.ts` reads both.
- `/workload`: backend returns `people[].days` as a `{date: cell}` map, types say an array aligned with `dates`.
  `/progress/week`: backend returns `tasks[]` with `percent`/`computed_*`/`effective_assignee_id`; types say `rows[]`
  with `current_percent`/`start`/`end`/`assignee_id`. `dashboard/normalize.ts` accepts both.
- `/reports/project/{id}`: backend's shape is flatter than `ProjectReport` (`start`/`end` at top level, extra
  `leave_impact`/`loan_impact`). The Report tab reads fields defensively. The dashboard computes portfolio KPIs from
  `/projects` instead of `/reports/portfolio` (whose backend shape also differs from types.ts).

**Behaviour**
- Parent tasks show a status derived from their rolled-up % (done at 100, in progress > 0), since the backend does
  not roll up `status`; their status cell is read-only.
- Gantt drag semantics (admin only): **move** pins the start (`pinned_start`) and lets effort compute the end; if the task
  already had a `pinned_end` (or is a milestone) that is shifted too. **Resize** pins both ends. Clearing pins is done
  in the task drawer (date pickers are clearable). Summary bars are not draggable.
- Drag-to-link: hover a bar, drag its **right** handle onto another row for FS, the **left** handle for SS (lag 0;
  edit lag later in the drawer). Clicking an arrow offers to delete it. Cycles are rejected by the API and toasted.
- Plan tree: drop on the top/bottom quarter of a row = before/after (same parent), middle = nest inside. Keyboard
  alternatives: row menu (Indent/Outdent/Move up/down) and Alt+Shift+←/→. Double-click (or F2) renames inline;
  single click opens the drawer after a short delay so double-click can win.
- Gantt shading uses Sat/Sun as weekly-off and shades every holiday returned by `/projects/{id}/gantt` (any group),
  since a project spans several calendars.

## 2026-12-10 — Workstream E (reports & team workload)

- **Report payloads are normalised locally (`data.ts`).** The merged backend (A) returns
  flatter, richer report shapes than `src/api/types.ts` describes (which the mock
  implements): `/reports/project/{id}` is flat (`project_id, name, …`) with `wbs`, `path`,
  `assignee_name`, `leave_impact[]`, `loan_impact[]`, `forecast_slip_days`;
  `/reports/portfolio` is `{as_of, kpis, projects[], overloaded_people[]}`; `/workload`
  returns `start/end` and per-person `days` as a `{date: cell}` map. Rather than change the
  shared API module (owned by B), `normalizeProjectReport / normalizePortfolio /
  normalizeWorkload` accept **both** the real and the mock shape (unit-tested in
  `data.test.ts`). F may later align `types.ts` with the backend and simplify these.
- Requests go through `http` from `@/api/client` (so mock mode still works); the
  `/workload` call passes the backend's optional `group_id` / `project_id` filters, which
  `workloadApi.get` does not expose. The group filter is also applied client-side
  (members of the group), since the mock ignores it; the mock ignores the project filter.
- **Routes**: `/reports` (portfolio), `/reports/workload` (team heatmap, SPEC §6.5),
  `/reports/:projectId` (project report). Workload filters live in the URL
  (`?from=&span=2w|4w|8w|13w&group=&project=`).
- **Project page "Report" tab** (C): import `ProjectReportView` from `@/features/reports`
  and render `<ProjectReportView projectId={id} />`. `index.ts` also exports the charts,
  the heatmap and the data hooks.
- **Charts** use the existing `EChart` wrapper and `useChartTheme()` so they recolour per
  theme. Actual = accent, planned = muted dashed / tick; status colours (success / warning /
  danger) are used only for health and overload, always with a text label or "!" glyph.
  ECharts' SVG renderer does not parse `rgb(r g b / a)`, so alpha colours are converted to
  `rgba()` in `charts.tsx`.
- **Heatmap** is HTML/CSS (not ECharts) for sticky name column, keyboard focus per cell and
  per-cell hover cards. Colour = allocated ÷ capacity (single-hue accent ramp; "Free" mode
  uses the success ramp for unallocated capacity); overload = danger + "!"; days with no
  capacity are hatched; a dot marks reduced capacity (half-day leave / loan). Day width
  adapts to the container (12–48 px) and scrolls beyond that.
- **PDF = browser print** (SPEC §1). `print.css` lays reports out for A4 portrait and the
  team workload for A4 landscape (named `@page`). "Print / PDF" first adds
  `html.pf-printing` (also added on `beforeprint`), narrowing the report to the A4 content
  width so ECharts resizes before the snapshot; it forces `color-scheme: light` so dark
  themes don't paint the page margins. Page headers are swapped for a print-only title block.
- **Excel**: "Export Excel" downloads `GET /reports/project/{id}/export.xlsx` via
  `reportsApi.exportXlsx` (the mock returns CSV content).

## 2026-12-10 — Workstream F (integration, `main`)

- **Settings keys aligned with the UI**: `week_start` uses the UI convention (date-fns `weekStartsOn`: 0 = Sunday, 1 = Monday; default 1). The backend default was `0` meaning Monday, which made date pickers start on Sunday. `theme` default key renamed to `theme_default` (what the UI reads/writes).
- **`default_weekly_off` is now honoured by the scheduler**: it is the weekly-off for people without a calendar group and for unassigned tasks (SPEC §4 said Sat/Sun; Sat/Sun is still the default). Changing it reschedules every project.
- **Default `date_format`** is `d MMM yyyy` (the UI default) instead of `yyyy-MM-dd`; date ranges only drop the first year for that style.
- **Dashboard greeting**: 05–12 morning, 12–17 afternoon, otherwise evening (local browser time), refreshed every minute.
- **Gantt initial scroll**: opens (and re-centres on zoom change) so both today and the start of the earliest unfinished leaf task are in view; if they can't both fit, today wins. The *Today* button still just centres on today.
- **Project page Report tab** now embeds workstream E's full `ProjectReportView` (KPIs, burn-up, phases, people, late/at-risk, milestones, leave & loan impact, Print/PDF + Excel) instead of C's smaller duplicate.
- **API shapes**: `src/api/types.ts` documents the mock's shapes; where the real backend differs (`/progress/week`, `/workload`, `/reports/*`, `/people/{id}/summary`, project `people_ids`/`next_milestone.id`) the features normalise both (`dashboard/normalize.ts`, `people/shared/normalize.ts`, `reports/data.ts`, `projects/hooks.ts#viewProject`). Verified against the live backend screen by screen.
- Feature-local `DECISIONS.md` files (C, E) were folded into this file.

