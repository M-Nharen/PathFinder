import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { groupsApi, leaveTypesApi, peopleApi, projectsApi, qk, settingsApi } from '@/api';
import type { CalendarGroup, LeaveType, Person, Project } from '@/api/types';
import { setDateFormat, setWeekStart } from './dates';

/** Server settings (date format, week start, company …). Applies date format globally. */
export function useSettings() {
  const q = useQuery({ queryKey: qk.settings, queryFn: settingsApi.get, staleTime: 5 * 60_000 });
  useEffect(() => {
    if (q.data?.date_format) setDateFormat(q.data.date_format);
    if (q.data?.week_start === 0 || q.data?.week_start === 1) setWeekStart(q.data.week_start);
  }, [q.data?.date_format, q.data?.week_start]);
  return q;
}

/** Commonly-needed id → entity maps shared across features. */
export function useLookups() {
  const people = useQuery({ queryKey: qk.people, queryFn: peopleApi.list, staleTime: 60_000 });
  const projects = useQuery({ queryKey: qk.projects, queryFn: projectsApi.list, staleTime: 60_000 });
  const groups = useQuery({ queryKey: qk.groups, queryFn: groupsApi.list, staleTime: 60_000 });
  const leaveTypes = useQuery({ queryKey: qk.leaveTypes, queryFn: leaveTypesApi.list, staleTime: 60_000 });
  return useMemo(
    () => ({
      people: people.data ?? [],
      projects: projects.data ?? [],
      groups: groups.data ?? [],
      leaveTypes: leaveTypes.data ?? [],
      personById: new Map<number, Person>((people.data ?? []).map((p) => [p.id, p])),
      projectById: new Map<number, Project>((projects.data ?? []).map((p) => [p.id, p])),
      groupById: new Map<number, CalendarGroup>((groups.data ?? []).map((g) => [g.id, g])),
      leaveTypeById: new Map<number, LeaveType>((leaveTypes.data ?? []).map((t) => [t.id, t])),
      isLoading: people.isLoading || projects.isLoading || groups.isLoading || leaveTypes.isLoading,
    }),
    [people.data, projects.data, groups.data, leaveTypes.data, people.isLoading, projects.isLoading, groups.isLoading, leaveTypes.isLoading],
  );
}
