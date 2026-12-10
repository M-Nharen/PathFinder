# Build prompts

Run in waves. Each prompt goes in its own Claude Code session with this repo attached.
Wave 1: A + B in parallel → merge both into `main`.
Wave 2: C + D + E in parallel (start from updated `main`) → merge.
Wave 3: F.

Common preamble (prepend to every prompt):

> Repo: M-Nharen/PathFinder. Read SPEC.md fully first — it is the contract. Work on branch `<BRANCH>` created from latest `main`. Only edit the paths your workstream owns (SPEC §7). Record any deviation in DECISIONS.md. Commit in small steps, push the branch, and when done open a PR into `main` with a summary and a checklist of what works / what's stubbed.

---

## A — Backend (`ws/backend`)
Build the complete FastAPI backend per SPEC §1, §3, §4, §5: models, schemas, all routers, admin auth (bcrypt + signed 30-day cookie; reads public, writes admin-only), services `calendar.py`, `scheduler.py` (FS/SS with lag, sequential_children, pinned dates + conflicts, capacity-aware durations with allocation %, half-day leave, loans, parent rollups, critical path/slack), `rollup.py`, `reports.py` (actual vs planned %, variance, health, weekly burn-up from ProgressLog), holiday CSV/.ics import, Excel export, `seed.py` with rich demo data (2 projects, ~40 tasks 3 levels deep, 8 people, 2 groups, holidays, leaves, a loan, 6 weeks of progress logs). `run.py`: first-run admin password prompt, `--lan`, `--seed`, serves `frontend/dist` if present, opens browser. Write pytest tests for the scheduler and calendar edge cases (holidays, leave, half-day, loans, cycles, SS lag, pinned conflict, 50% allocation doubles duration) and for % rollups/delta progress. All tests must pass.

## B — Frontend core (`ws/frontend-core`)
Scaffold `frontend/` (Vite + React + TS + Tailwind + Router + TanStack Query + Zustand + ECharts + framer-motion + cmdk + lucide) per SPEC §1, §2, §6. Deliver: the 5 themes + system mode as CSS variables, ThemeProvider, full Settings feature (appearance, density, font scale, accent override, reduce motion, calendar defaults, leave types, admin password, backup), polished design system in `components/ui` (every component listed in §2, with dark/light correctness and focus states), AppShell with collapsible sidebar, topbar, breadcrumbs, Ctrl+K palette, admin unlock modal + `useCan()`, toasts, skeletons, empty states. Typed API client for EVERY endpoint in §5 plus a realistic mock layer (`src/api/mock`, `VITE_USE_MOCK=1`) generated to match the seed data shape. Design the logo (compass needle + dotted route + waypoint) as SVGs per §6 and use it in the sidebar, login and favicon. Create `src/features/index.ts` + stub `routes.tsx` for every feature so other workstreams just fill them in. Configure Vite build output to `frontend/dist`. Make it look genuinely premium — study good SaaS dashboards (Linear, Height, Notion) for spacing and type rhythm.

## C — Projects, Plan tree & Gantt (`ws/frontend-projects`)
Implement SPEC §6 screens 1–3 in `features/{dashboard,projects,gantt,tasks}`: Dashboard, Projects list + create/edit, Project page tabs (Plan tree table with inline edit, drag reorder/re-parent, inherited assignee shown muted; Board kanban; Timeline), task drawer (all task fields, dependencies editor with FS/SS + lag, progress history mini-chart). Build the custom Gantt: virtualized rows, zoom day/week/month/quarter, today line, weekend/holiday shading, progress-filled bars, summary bars, milestones, curved FS/SS arrows, critical-path toggle, drag move/resize and drag-to-link (admin only), conflict badges, hover cards, smooth animations. Use the API client from B; work against mock until backend is merged.

## D — People, Calendars, Leave, Loans, Weekly update (`ws/frontend-people`)
Implement SPEC §6 screens 4, 6, 7, 8, 9 in `features/{people,calendars,leave,loans,weekly}`: People list (search, group filter, add, inline rename of name and employee no.), Person page (Week grid with allocation chips + capacity bars + leave/holiday shading, personal cross-project timeline, workload heatmap, leave balance donuts + history, loans), Calendars (group year-view click-to-toggle holidays, weekly-off toggles, members, CSV/.ics import), Leave tracker (team month calendar, balances table, add-leave modal with half-day, quota editing), Loans tracker (timeline + capacity-lost summary), Weekly Update (week picker, grouped rows, slider + numeric box with `= absolute | + delta` toggle, notes, quick done, planned-% hint, batch save with optimistic UI).

## E — Reports & Team workload (`ws/frontend-reports`)
Implement SPEC §6 screens 5 and 10 in `features/reports` (+ a `features/reports/workload` route): Portfolio report and per-project report with KPI tiles, burn-up (actual vs planned) chart, progress by phase, per-person contribution, late/at-risk tables, milestones, leave & loan impact; team workload heatmap (people × days, filters). Follow ECharts theming from CSS variables so charts recolor per theme. Add a print stylesheet producing a clean A4 PDF report and an "Export Excel" button.

## F — Integration (`main`)
Merge all branches, resolve conflicts, wire routes, switch off mocks, run backend tests, `npm run build`, start `python run.py --seed`, click through every screen and fix broken API/type mismatches. Add a small Playwright smoke test (open each route, no console errors). Write README with screenshots, setup (`pip install -r requirements.txt`, `python run.py`), admin password reset instructions, and backup notes. Commit `frontend/dist` so users need only Python.
