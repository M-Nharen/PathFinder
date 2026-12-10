import type { GanttResponse, ID, Person, Project } from '@/api/types';

export function ProjectTimeline(_props: {
  project: Project; gantt: GanttResponse | undefined; loading: boolean; error: unknown; onRetry: () => void;
  personById: Map<number, Person>; onOpenTask: (id: ID) => void;
}) {
  return null;
}
