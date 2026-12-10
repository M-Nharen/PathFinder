# Decisions — Workstream E (Reports & Team workload, `ws/frontend-reports`)

Kept inside `src/features/reports` because E may only edit this path; workstream F should
append this section to the root `DECISIONS.md` when integrating.

## 2026-12-10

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
