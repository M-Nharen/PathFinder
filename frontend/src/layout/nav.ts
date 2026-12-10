import {
  BarChart3, CalendarDays, ClipboardCheck, FolderKanban, Gauge, Handshake, LayoutDashboard, Palmtree, Settings, Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Two-key "g x" shortcut */
  key?: string;
  end?: boolean;
}

export const NAV_MAIN: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, key: 'd', end: true },
  { to: '/projects', label: 'Projects', icon: FolderKanban, key: 'p' },
  { to: '/people', label: 'People', icon: Users, key: 'e' },
  { to: '/weekly', label: 'Weekly Update', icon: ClipboardCheck, key: 'w' },
];
export const NAV_PLAN: NavItem[] = [
  { to: '/calendars', label: 'Calendars', icon: CalendarDays, key: 'c' },
  { to: '/leave', label: 'Leave', icon: Palmtree, key: 'l' },
  { to: '/loans', label: 'Loans', icon: Handshake, key: 'o' },
];
export const NAV_INSIGHT: NavItem[] = [
  { to: '/reports', label: 'Reports', icon: BarChart3, key: 'r', end: true },
  { to: '/reports/workload', label: 'Team workload', icon: Gauge, key: 'k' },
];
export const NAV_SETTINGS: NavItem = { to: '/settings', label: 'Settings', icon: Settings, key: 's' };

export const ALL_NAV = [...NAV_MAIN, ...NAV_PLAN, ...NAV_INSIGHT, NAV_SETTINGS];
