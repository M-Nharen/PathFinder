# Decisions

Record any deviation from SPEC.md here (date, workstream, decision, why).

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
