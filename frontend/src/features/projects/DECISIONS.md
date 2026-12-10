# Decisions — Workstream C (dashboard, projects, gantt, tasks)

Kept here because this workstream may only edit `src/features/{dashboard,projects,gantt,tasks}`.
Workstream F: please fold these into the root `DECISIONS.md` when integrating.

## 2026-12-10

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
