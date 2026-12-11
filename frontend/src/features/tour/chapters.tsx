import {
  BarChart3, CalendarDays, ClipboardCheck, Compass, FolderKanban, GanttChartSquare, Handshake, Palmtree, Settings, Users,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * How a step finds the thing it points at.
 * - sel:  CSS selector (default: common interactive/heading elements)
 * - text: match on aria-label / visible text / placeholder (case-insensitive "starts with")
 * - in:   scope selector to search inside (default: whole page)
 * No target, or target not on screen → the step shows as a centred card.
 */
export interface Target {
  sel?: string;
  text?: string;
  in?: string;
}

export interface Step {
  title: string;
  body: ReactNode;
  /** Page to show. Tokens: ":project" = first project, ":person" = first person. */
  route?: string;
  target?: Target;
  /** Shown when the target needs the admin unlock to appear (e.g. "Add task" buttons). */
  admin?: boolean;
  /** Only show this step to admins / to view-only users. */
  only?: 'admin' | 'viewer';
}

export interface Chapter {
  id: string;
  title: string;
  blurb: string;
  icon: LucideIcon;
  steps: Step[];
}

const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-text">{children}</strong>;
const K = ({ children }: { children: ReactNode }) => <kbd className="pf-kbd">{children}</kbd>;

const btn = (text: string, scope = 'main'): Target => ({ text, in: scope });
const tab = (text: string): Target => ({ sel: '[role=tab]', text, in: 'main' });
const heading = (text: string): Target => ({ sel: 'h1,h2,h3,h4', text, in: 'main' });

export const CHAPTERS: Chapter[] = [
  {
    id: 'basics',
    title: 'Getting around',
    blurb: 'The layout, search, themes and admin vs view-only.',
    icon: Compass,
    steps: [
      {
        route: '/',
        title: 'Welcome to PathFinder 🧭',
        body: (
          <>
            PathFinder plans projects, schedules tasks around everyone's holidays, leave and workload, and tracks progress week by week.
            Use <B>Next</B> (or <K>→</K>) to move on, <B>Back</B> (<K>←</K>) to go back, and <K>Esc</K> to leave the tour at any time.
          </>
        ),
      },
      {
        route: '/',
        target: { sel: 'aside nav' },
        title: 'The sidebar',
        body: (
          <>
            Everything lives here. <B>Workspace</B> is your day-to-day (dashboard, projects, people, weekly update), <B>Planning</B> holds
            calendars, leave and loans, and <B>Insights</B> has reports. Your active projects are listed at the bottom with their % complete.
          </>
        ),
      },
      {
        route: '/',
        target: { sel: 'aside button[aria-label="Search and commands"]' },
        title: 'Search anything',
        body: (
          <>
            Press <K>Ctrl</K> <K>K</K> to jump to any project, task or person, switch theme, or run actions like "Add leave".
            Tip: press <K>G</K> then a letter to jump straight to a page, e.g. <K>G</K> <K>P</K> for Projects.
          </>
        ),
      },
      {
        route: '/',
        target: { sel: 'header button[aria-label="Change theme"]' },
        title: 'Themes',
        body: <>Switch between Midnight, Daylight, Forest, Dusk, High contrast or follow your system. More display options are in Settings.</>,
      },
      {
        route: '/',
        target: { sel: 'aside button', text: 'View only' },
        only: 'viewer',
        title: 'View-only vs admin',
        body: (
          <>
            Anyone can look at everything, but only the <B>admin</B> can change things. Click this lock and enter the admin password to
            unlock editing. Your laptop remembers it for 30 days. When unlocked, this turns green and says <B>Admin</B>.
          </>
        ),
      },
      {
        route: '/',
        target: { sel: 'aside button', text: 'Admin' },
        only: 'admin',
        title: 'Admin mode',
        body: <>You're unlocked, so all edit buttons are visible. To lock again, use the green lock icon at the top right → <B>Lock</B>.</>,
      },
      {
        route: '/',
        target: heading(''),
        title: 'The dashboard',
        body: (
          <>
            Your home page: every project's progress and health, the average progress vs plan, who is overloaded this week, tasks in
            flight and upcoming leave. Start each day here.
          </>
        ),
      },
      {
        route: '/',
        target: { sel: 'aside button[aria-label="Tutorial"]' },
        title: 'Come back anytime',
        body: <>This tutorial is always one click away here, or from the <B>?</B> button at the top right. You can replay any chapter.</>,
      },
    ],
  },
  {
    id: 'projects',
    title: 'Projects & tasks',
    blurb: 'Create projects, build the task tree, subtasks, assignees and dependencies.',
    icon: FolderKanban,
    steps: [
      {
        route: '/projects',
        target: btn('New project'),
        admin: true,
        title: 'Create a project',
        body: (
          <>
            A project is the top level: it holds all its tasks. Give it a name, a short code (like <B>APL</B>), a start date and an
            optional target end date. Tasks are scheduled from the start date.
          </>
        ),
      },
      {
        route: '/projects',
        target: tab('Open'),
        title: 'Filter projects',
        body: <>Filter by status (planning, active, on hold, done) or search by name. Click any project card to open it.</>,
      },
      {
        route: '/projects/:project',
        target: { sel: 'main h1' },
        title: 'The project page',
        body: (
          <>
            The ring shows actual % complete. The pills show status, <B>health</B> (on track / at risk / late) and how many points you are
            ahead of or behind plan. Health compares actual progress with where you should be by today.
          </>
        ),
      },
      {
        route: '/projects/:project',
        target: tab('Plan'),
        title: 'Four views of one project',
        body: (
          <>
            <B>Plan</B> is the task tree, <B>Timeline</B> is the Gantt chart, <B>Board</B> is a kanban by status, and <B>Report</B> is
            the full progress report.
          </>
        ),
      },
      {
        route: '/projects/:project',
        target: { sel: 'main input', text: 'New task name' },
        admin: true,
        title: 'Add tasks',
        body: <>Type a task name and press <K>Enter</K>. To add many quickly, just keep typing and pressing Enter.</>,
      },
      {
        route: '/projects/:project',
        target: { sel: 'main button', text: 'Actions for' },
        admin: true,
        title: 'Subtasks, dependencies & more',
        body: (
          <>
            Each row's <B>⋯</B> menu adds a subtask, opens the full task editor, or deletes it. Subtasks can have their own subtasks, as
            deep as you like. You can also <B>drag rows</B>: drop on the middle of a row to nest under it.
          </>
        ),
      },
      {
        route: '/projects/:project',
        target: { sel: 'main button', text: 'Effort in working days' },
        title: 'Effort and allocation',
        body: (
          <>
            <B>Effort</B> is how many working days the task needs at full time. <B>Alloc</B> is how much of the person's day it gets:
            a 4-day task at 50% takes 8 working days. Click either to edit. You don't need dates: PathFinder works them out.
          </>
        ),
      },
      {
        route: '/projects/:project',
        title: 'How auto-scheduling works',
        body: (
          <>
            A task starts after its predecessors, on the assignee's next working day, skipping weekends, holidays, leave and loan time.
            If someone takes leave, their tasks and everything after them move automatically. You can still <B>pin</B> a fixed start or end
            date in the task editor; if a pinned date clashes, the task gets a conflict warning.
          </>
        ),
      },
      {
        route: '/projects/:project',
        title: 'Assignees & inheritance',
        body: (
          <>
            A subtask without an assignee belongs to its parent's owner, shown in <B>muted</B> text so you can tell it's inherited.
            Assign someone directly to override it.
          </>
        ),
      },
      {
        route: '/projects/:project',
        title: 'Dependencies: parallel or in sequence',
        body: (
          <>
            Open a task (click its name or ⋯ → Edit) to add dependencies. <B>Finish-to-start</B> means "start after X finishes";
            <B> start-to-start</B> means "start when X starts". Both allow a lag in days. Tasks without dependencies run in parallel. A
            parent with <B>Run children in sequence</B> switched on chains its subtasks for you.
          </>
        ),
      },
      {
        route: '/projects/:project',
        target: btn('Reschedule'),
        admin: true,
        title: 'Reschedule & edit',
        body: <>Scheduling runs automatically after every change. <B>Reschedule</B> forces a full recalculation; <B>Edit</B> changes project details.</>,
      },
    ],
  },
  {
    id: 'timeline',
    title: 'Timeline (Gantt)',
    blurb: 'Read and edit the Gantt chart: zoom, critical path, dragging bars.',
    icon: GanttChartSquare,
    steps: [
      {
        route: '/projects/:project/timeline',
        target: { sel: 'main .pf-card[role=group]' },
        title: 'The Gantt chart',
        body: (
          <>
            Each bar is a task across the calendar; the <B>filled part</B> is its % complete. Parent tasks show as summary bars,
            milestones as <B>◆</B> diamonds, and arrows show dependencies. Weekends and holidays are shaded.
          </>
        ),
      },
      {
        route: '/projects/:project/timeline',
        target: tab('Day'),
        title: 'Zoom',
        body: <>Switch between Day, Week, Month and Quarter to zoom in on details or see the whole project.</>,
      },
      {
        route: '/projects/:project/timeline',
        target: btn('Today'),
        title: 'Jump to today',
        body: <>Scrolls the chart back to today's line.</>,
      },
      {
        route: '/projects/:project/timeline',
        target: { sel: 'main button,main [role=switch],main label', text: 'Critical path' },
        title: 'Critical path',
        body: (
          <>
            Highlights in red the chain of tasks with no spare time. If any of these slips, the whole project finishes later, so these
            are the tasks to watch.
          </>
        ),
      },
      {
        route: '/projects/:project/timeline',
        admin: true,
        title: 'Edit by dragging',
        body: (
          <>
            As admin you can <B>drag a bar</B> to move it, <B>drag its edges</B> to change its length (this pins its dates), and drag
            from one bar to another to <B>create a dependency</B>. Hover any bar for its details.
          </>
        ),
      },
      {
        route: '/projects/:project/board',
        target: heading('In progress'),
        title: 'Board view',
        body: <>The same tasks as a kanban board by status. Filter by person using the avatars at the top.</>,
      },
    ],
  },
  {
    id: 'people',
    title: 'People',
    blurb: 'Add employees, rename them, and see what each person is doing.',
    icon: Users,
    steps: [
      {
        route: '/people',
        target: btn('Add person'),
        admin: true,
        title: 'Add people',
        body: <>Each person has a name and an employee number. Add them to one or more <B>calendars</B> so they get those holidays.</>,
      },
      {
        route: '/people',
        target: { sel: 'main button', text: 'Edit name' },
        admin: true,
        title: 'Rename anytime',
        body: (
          <>
            Click a name or employee number to change it. Nothing breaks: tasks, leave and history stay linked to the person, not to
            their name.
          </>
        ),
      },
      {
        route: '/people',
        target: { sel: 'main thead' },
        title: 'This week at a glance',
        body: <>The <B>This week</B> column shows how loaded each person is. Click a person to open their page.</>,
      },
      {
        route: '/people/:person',
        target: tab('Week'),
        title: 'Weekly tracking',
        body: (
          <>
            <B>Week</B> shows each day with the tasks they're on and how much of the day each takes. Leave and holidays are shaded, and the
            capacity bar turns red when they're booked over 100%. Use the arrows to move between weeks.
          </>
        ),
      },
      {
        route: '/people/:person',
        target: tab('Timeline'),
        title: 'Overall tracking',
        body: (
          <>
            <B>Timeline</B> is their personal Gantt across all projects, <B>Workload</B> is a heatmap of busy and free days,
            <B> Leave</B> shows their balances and history, and <B>Loans</B> shows time lent to other projects.
          </>
        ),
      },
    ],
  },
  {
    id: 'calendars',
    title: 'Calendars & holidays',
    blurb: 'Shared holiday calendars entered once, plus weekly offs.',
    icon: CalendarDays,
    steps: [
      {
        route: '/calendars',
        target: btn('New calendar'),
        admin: true,
        title: 'Calendar groups',
        body: (
          <>
            A calendar is a set of people who share holidays, e.g. "India office". Enter holidays <B>once</B> and they apply to everyone
            in it. A person can be in several calendars; they get all of those holidays.
          </>
        ),
      },
      {
        route: '/calendars',
        target: btn('Mon'),
        admin: true,
        title: 'Weekly offs',
        body: <>Toggle which weekdays are off for this calendar, e.g. Sat + Sun, or Fri + Sat.</>,
      },
      {
        route: '/calendars',
        target: heading('20'),
        admin: true,
        title: 'Add holidays by clicking',
        body: <>Click any day in the year view to mark it as a holiday and name it. Click again to remove it.</>,
      },
      {
        route: '/calendars',
        target: btn('Import CSV'),
        admin: true,
        title: 'Import a holiday list',
        body: (
          <>
            Got the office holiday list as a spreadsheet or calendar file? Import a <B>CSV</B> (date, name) or an <B>.ics</B> file
            to add them all at once.
          </>
        ),
      },
      {
        route: '/calendars',
        target: btn('Manage'),
        admin: true,
        title: 'Members',
        body: <>Choose who belongs to this calendar. Personal days off go under <B>Leave</B> instead.</>,
      },
    ],
  },
  {
    id: 'leave',
    title: 'Leave tracker',
    blurb: 'Record leave, half-days, quotas and balances.',
    icon: Palmtree,
    steps: [
      {
        route: '/leave',
        target: btn('Add leave'),
        admin: true,
        title: 'Record leave',
        body: (
          <>
            Pick the person, leave type and dates; single days can be a <B>half-day</B>. Their tasks reschedule automatically around it.
            You can also click any cell in the calendar below.
          </>
        ),
      },
      {
        route: '/leave',
        target: { sel: 'main thead' },
        title: 'Team leave calendar',
        body: <>One row per person for the month, so you can spot weeks when too many people are away. Use the arrows to change month.</>,
      },
      {
        route: '/leave',
        target: heading('Balances'),
        title: 'Balances & quotas',
        body: (
          <>
            How many days each person has used and has left, per leave type. Each type has a yearly quota (set in <B>Settings → Leave
            types</B>), which you can override per person here.
          </>
        ),
      },
    ],
  },
  {
    id: 'loans',
    title: 'Loans',
    blurb: 'Track people lent to other projects or teams.',
    icon: Handshake,
    steps: [
      {
        route: '/loans',
        target: btn('Lend a person'),
        admin: true,
        title: 'Lend someone out',
        body: (
          <>
            When someone works on another project or team for a while, record it here: who, where, dates and what share of their time
            (e.g. 50%). Their capacity drops for those dates and their tasks here stretch out to match.
          </>
        ),
      },
      {
        route: '/loans',
        target: heading('Capacity lost per project'),
        title: 'What it costs',
        body: <>See how many working days each project and person lost to loans, plus a timeline of every loan.</>,
      },
    ],
  },
  {
    id: 'weekly',
    title: 'Weekly update',
    blurb: 'Log % complete every week, which feeds every report.',
    icon: ClipboardCheck,
    steps: [
      {
        route: '/weekly',
        target: heading('Weekly Update'),
        title: 'Your weekly ritual',
        body: (
          <>
            Once a week, update how far each active task has got. This is what keeps progress, health and reports accurate. The week
            picker at the top lets you fill in past weeks too.
          </>
        ),
      },
      {
        route: '/weekly',
        target: tab('= absolute'),
        title: 'Two ways to enter %',
        body: (
          <>
            <B>= absolute</B>: type the total, e.g. "now 60% done". <B>+ delta</B>: type what was done this week, e.g. "+15", and it's
            added to last week's figure. Each row can switch with its own <B>=</B> / <B>+</B> buttons.
          </>
        ),
      },
      {
        route: '/weekly',
        target: tab('Behind plan'),
        title: 'Focus filters',
        body: <>Show only tasks that are behind plan or not yet updated this week. The grey tick on each bar is where the task should be by now.</>,
      },
      {
        route: '/weekly',
        target: { sel: 'main button', text: 'Mark done' },
        admin: true,
        title: 'Notes & done',
        body: (
          <>
            Add a note to any update, or mark a task 100% done in one click. When you've made changes, press <B>Save all</B> (or <K>Ctrl</K>{' '}
            <K>S</K>).
          </>
        ),
      },
    ],
  },
  {
    id: 'reports',
    title: 'Reports & workload',
    blurb: 'Project reports, burn-up charts, exports and the team heatmap.',
    icon: BarChart3,
    steps: [
      {
        route: '/reports',
        target: { sel: 'main thead' },
        title: 'Portfolio report',
        body: <>Every project side by side: actual vs planned %, variance, health, late tasks and target dates. Click a project for its full report.</>,
      },
      {
        route: '/projects/:project/report',
        target: heading('Burn-up'),
        title: 'Project report',
        body: (
          <>
            The <B>burn-up</B> chart compares actual progress (from your weekly updates) with the plan. Below it: progress per phase,
            each person's contribution, late and at-risk tasks, milestones, and how much leave and loans affected the project.
          </>
        ),
      },
      {
        route: '/projects/:project/report',
        target: btn('Export Excel'),
        title: 'Export',
        body: <><B>Print / PDF</B> gives a clean printable report; <B>Export Excel</B> downloads the data as a spreadsheet.</>,
      },
      {
        route: '/reports/workload',
        target: tab('Load'),
        title: 'Team workload',
        body: (
          <>
            A heatmap of every person × day. <B>Load</B> shows how booked they are (red = over capacity), <B>Free</B> shows spare time,
            handy for finding who can take a new task. Change the range with the tabs at the top.
          </>
        ),
      },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    blurb: 'Appearance, calendar defaults, leave types, password and backups.',
    icon: Settings,
    steps: [
      {
        route: '/settings',
        target: heading('Theme'),
        title: 'Appearance',
        body: <>Pick a theme, an accent colour, compact or comfortable spacing, and text size. These are saved on this device.</>,
      },
      {
        route: '/settings',
        target: { sel: 'main button', text: 'Calendar defaults' },
        title: 'Workspace settings',
        body: (
          <>
            <B>Calendar defaults</B>: week start, date format, hours per day. <B>Leave types</B>: add types and yearly quotas.
            <B> Admin password</B>: change it. <B>Backup & data</B>: download your whole database as one file, or restore one.
          </>
        ),
      },
      {
        route: '/settings',
        title: "You're all set 🎉",
        body: (
          <>
            A good start: create a calendar with your holidays → add people → create a project and its tasks → update progress every
            week. Replay any chapter anytime from <B>Tutorial</B> in the sidebar.
          </>
        ),
      },
    ],
  },
];
