# PathFinder frontend

React 18 + TypeScript + Vite + Tailwind. Built output goes to `frontend/dist`, which FastAPI serves.

```bash
npm install
npm run dev        # proxies /api to http://127.0.0.1:5000 (python run.py)
npm run dev:mock   # no backend needed — in-browser mock API (admin password: admin)
npm run build      # type-check + production build into dist/
npm test           # vitest (date utils + mock API behaviour)
```

## Map for feature workstreams

| Need | Use |
|---|---|
| API calls | `import { projectsApi, tasksApi, qk, … } from '@/api'` — one module per router, all types in `api/types.ts`, query keys in `api/queryKeys.ts` |
| UI primitives | `@/components/ui` — Button, IconButton, Card, StatCard, Badge, HealthPill, Avatar(Group), Modal, Drawer, Tabs, Segmented, Table/DataTable, Input, Textarea, Field, Switch, Checkbox, Select, DatePicker, ProgressRing, ProgressBar, EmptyState, Toast (`toast.success()`), Tooltip, Skeleton*, Popover, Menu, ColorPicker, `confirm()` |
| Page chrome | `Page`, `PageHeader` from `@/components`; `useCrumb(name)` from `@/layout` |
| Charts | `<EChart option={(t) => ({ … })} />` — `t` holds live theme colours |
| Permissions | `useCan()` → `can('edit')`; `useRequireAdmin()(fn)` opens the unlock modal; `<AdminOnly>` |
| Lookups | `useLookups()` → people/projects/groups/leaveTypes + `…ById` maps |
| Dates | `@/lib/dates` — `formatDate`, `mondayOf`, `eachDayISO`, `workingDaysBetween`, `todayISO` … (ISO strings, local time) |
| Theme tokens | Tailwind colours `bg-surface`, `text-muted`, `bg-accent/10`, `border-border`, `bg-weekend`, `bg-holiday`, `bg-gantt-grid` … |

Add your screens by editing your feature's `routes.tsx` (already registered in `src/features/index.ts`).
Keyboard: `Ctrl/⌘+K` palette, `Ctrl/⌘+B` sidebar, `g` then `d/p/e/w/c/l/o/r/k/s` to jump.
