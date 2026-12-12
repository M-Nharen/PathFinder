# PathFinder

A local, multi-project planner and tracker: nested tasks, FS/SS dependencies, auto-scheduling
around holidays, leave, loans and capacity, people workload, weekly progress logging, Gantt
timelines and reports. Runs on your laptop with one command — **only Python is needed**
(the built web app in `frontend/dist` is committed).

![Dashboard](docs/screenshots/dashboard.png)

| Gantt timeline | Plan tree |
|---|---|
| ![Gantt](docs/screenshots/gantt.png) | ![Plan](docs/screenshots/plan.png) |
| **Weekly update** | **Person week** |
| ![Weekly update](docs/screenshots/weekly-update.png) | ![Person week](docs/screenshots/person-week.png) |
| **Team workload** | **Project report** |
| ![Team workload](docs/screenshots/team-workload.png) | ![Project report](docs/screenshots/project-report.png) |

Five themes (Midnight, Daylight, Forest, Dusk, High contrast) plus *System*.

## Quick start

Requires Python 3.11+.

```bash
pip install -r requirements.txt
```

```bash
python run.py
```

The first run asks you to choose an **admin password**, creates `data/pathfinder.db`, starts the
server on <http://127.0.0.1:5000> and opens your browser.

| Option | What it does |
|---|---|
| `python run.py --seed` | wipe planning data and load the demo (2 projects, 8 people, holidays, leave, loans, 6 weeks of progress) |
| `python run.py --lan` | listen on `0.0.0.0` so others on your network can open it |
| `python run.py --port 8080` | use another port |
| `python run.py --no-browser` | don't open a browser window |
| `python run.py --clear` | delete **all** projects, tasks, people, calendars, leave and loans (asks you to type `yes`); keeps the admin password and settings |
| `python run.py --reset-password` | set a new admin password and exit |

`PATHFINDER_ADMIN_PASSWORD` can supply the password non-interactively (first run or reset).
`PATHFINDER_DATA_DIR` (folder) or `PATHFINDER_DB_URL` (SQLAlchemy URL) move the database.

## Use it from your phone

Start with `python run.py --lan`. The terminal prints the exact address to open (e.g. `http://192.168.1.23:5000/`).
Your phone must be on the **same Wi-Fi** as the laptop, and the laptop must stay on with PathFinder running.
If the page won't load, allow Python through the firewall (Windows: "Private networks"). Phones get view-only access
until you unlock admin with the password.

## Tutorial

PathFinder has a built-in guided tour that spotlights the real screens and explains every feature in 10 short chapters
(getting around, projects & tasks, Gantt, people, calendars, leave, loans, weekly update, reports, settings).
It opens automatically on first visit; start it anytime from **Tutorial** in the sidebar, the **?** button at the top right,
or **Ctrl+K → Start tutorial**. Use → / ← to move and Esc to leave.

## Admin vs view-only

Anyone who can open the page can **read** everything. Changes need the admin password: click the
lock icon (top right) to unlock; tick *Remember me* for a 30-day session. Lock again from the same
menu. View-only users don't see edit controls.

### Forgot the admin password?

Stop the server and run:

```bash
python run.py --reset-password
```

Changing the password (Settings → Admin password, or the reset above) signs out every other
admin session.

## Backups

All data lives in a single SQLite file, `data/pathfinder.db`.

- **From the app:** Settings → Backup & data → *Download .db* (admin). *Upload backup…* restores a
  file; the previous database is kept next to it as `pathfinder.pre-restore.db`.
- **By hand:** stop the server and copy `data/pathfinder.db` somewhere safe. To restore, put the
  copy back under the same name.
- *Reset demo data* in the same screen replaces everything with the demo dataset (keeps the
  admin password and settings).

## How scheduling works (short version)

- Leaf tasks have an **effort** in working days at 100%; a 50% allocation takes twice as long.
- A person's working days come from their **calendar groups** (weekly-off days + holidays), minus
  **leave** (half days count 0.5) and **loans** (lent capacity). People without a group and
  unassigned tasks use the *default weekly off* from Settings → Calendar defaults.
- **Dependencies**: finish→start or start→start with a lag in working days (may be negative).
  Cycles are rejected. A parent's *sequential children* run one after another.
- Dragging a Gantt bar **pins** its dates; a pinned date that breaks a dependency is flagged as a
  conflict. Clear pins in the task drawer.
- Everything is rescheduled automatically after any change; the critical path and slack are
  recalculated too. Progress is logged weekly (`=` absolute or `+` delta) and rolled up by weight.

Full rules: [SPEC.md](SPEC.md) §4; deviations and interpretations: [DECISIONS.md](DECISIONS.md).

## Exports

- **Excel:** Reports → a project → *Export Excel* (summary, tasks, burn-up, people, milestones).
- **PDF:** *Print / PDF* on the report pages uses a print stylesheet laid out for A4 — choose
  "Save as PDF" in the print dialog.

## Development

```
backend/   FastAPI + SQLAlchemy app (routers, scheduler, reports) and pytest tests
frontend/  React 18 + TypeScript + Vite + Tailwind; built into frontend/dist
run.py     launcher
```

Backend tests:

```bash
python -m pytest backend
```

Frontend (Node 20+):

```bash
cd frontend && npm install
```

```bash
npm run dev       # http://localhost:5173, proxies /api to python run.py on :5000
```

```bash
npm run build     # type-check + build into frontend/dist (commit the result)
```

```bash
npm test          # vitest unit tests
```

End-to-end smoke test (starts its own server on port 5055 with a throw-away database and opens
every screen as viewer and admin, failing on console errors or failed API calls):

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

API docs are served at <http://127.0.0.1:5000/api/docs>.

## License

See [LICENSE](LICENSE).
