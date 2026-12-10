import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  dependenciesApi, projectsApi, qk, tasksApi,
  type DependencyInput, type ID, type Project, type ProjectInput, type TaskInput, type TaskMoveRequest, type TaskPatch, type TaskRow,
} from '@/api';
import { toast } from '@/components/ui';

/* ------------------------------------------------------------------ normalisation */
/**
 * The backend returns a few additive fields under slightly different names than the
 * mock/types.ts (e.g. `people_ids` vs `member_ids`, `next_milestone.id` vs `.task_id`).
 * Read both so the UI works against either. See DECISIONS.md (workstream C).
 */
type LooseProject = Project & { people_ids?: ID[]; next_milestone?: { task_id?: ID; id?: ID; name: string; date: string } | null; variance?: number; conflict_count?: number; done_count?: number; leaf_count?: number };

export interface ProjectView extends Project {
  memberIds: ID[];
  milestone: { taskId: ID; name: string; date: string } | null;
  variance: number;
  conflictCount: number;
}

export function viewProject(p: Project): ProjectView {
  const lp = p as LooseProject;
  const ms = lp.next_milestone;
  return {
    ...p,
    memberIds: lp.member_ids ?? lp.people_ids ?? [],
    milestone: ms ? { taskId: (ms.task_id ?? ms.id) as ID, name: ms.name, date: ms.date } : null,
    variance: lp.variance ?? (p.percent ?? 0) - (p.planned_percent ?? 0),
    conflictCount: lp.conflict_count ?? 0,
  };
}

/* ------------------------------------------------------------------ queries */
export function useProjects() {
  return useQuery({ queryKey: qk.projects, queryFn: projectsApi.list, select: (ps) => ps.map(viewProject) });
}

export function useProject(id: ID) {
  return useQuery({ queryKey: qk.project(id), queryFn: () => projectsApi.get(id), select: viewProject, enabled: Number.isFinite(id) });
}

export function useProjectTasks(id: ID) {
  return useQuery({ queryKey: qk.projectTasks(id), queryFn: () => projectsApi.tasks(id), enabled: Number.isFinite(id) });
}

export function useGanttData(id: ID) {
  return useQuery({ queryKey: qk.gantt(id), queryFn: () => projectsApi.gantt(id), enabled: Number.isFinite(id) });
}

/** Everything that may change after a scheduling mutation. */
export function invalidatePlanning(qc: QueryClient, projectId?: ID) {
  if (projectId != null) qc.invalidateQueries({ queryKey: qk.project(projectId) });
  qc.invalidateQueries({ queryKey: qk.projects });
  qc.invalidateQueries({ queryKey: ['tasks'] });
  qc.invalidateQueries({ queryKey: ['reports'] });
  qc.invalidateQueries({ queryKey: ['progress'] });
  qc.invalidateQueries({ queryKey: ['workload'] });
  qc.invalidateQueries({ queryKey: ['people'] });
}

/* ------------------------------------------------------------------ project mutations */
export function useSaveProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: ID; body: ProjectInput }) => (id ? projectsApi.update(id, body) : projectsApi.create(body)),
    onSuccess: (p, v) => {
      invalidatePlanning(qc, p.id);
      toast.success(v.id ? 'Project updated' : 'Project created');
    },
    onError: (e) => toast.fromError(e),
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: ID) => projectsApi.remove(id),
    onSuccess: (_r, id) => {
      // Drop the deleted project's cached queries first so the still-mounted page doesn't refetch (404) them.
      const gone = (k: readonly unknown[]) => (k[0] === 'projects' || (k[0] === 'reports' && k[1] === 'project')) && k[k[0] === 'projects' ? 1 : 2] === id;
      qc.removeQueries({ predicate: (q) => gone(q.queryKey) });
      qc.invalidateQueries({ predicate: (q) => !gone(q.queryKey) && ['projects', 'tasks', 'reports', 'progress', 'workload', 'people'].includes(String(q.queryKey[0])) });
      toast.success('Project deleted');
    },
    onError: (e) => toast.fromError(e),
  });
}

/* ------------------------------------------------------------------ task mutations */
/** Optimistically patch a row in the cached task list. */
function patchCachedRow(qc: QueryClient, projectId: ID, taskId: ID, patch: Partial<TaskRow>) {
  const prev = qc.getQueryData<TaskRow[]>(qk.projectTasks(projectId));
  if (prev) qc.setQueryData<TaskRow[]>(qk.projectTasks(projectId), prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
  return prev;
}

export function useUpdateTask(projectId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: ID; patch: TaskPatch; silent?: boolean }) => tasksApi.update(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.projectTasks(projectId) });
      return { prev: patchCachedRow(qc, projectId, id, patch as Partial<TaskRow>) };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.projectTasks(projectId), ctx.prev);
      toast.fromError(e);
    },
    onSuccess: (_t, v) => { if (!v.silent) toast.success('Task saved'); },
    onSettled: () => invalidatePlanning(qc, projectId),
  });
}

export function useCreateTask(projectId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TaskInput) => tasksApi.create(body),
    onSuccess: () => toast.success('Task added'),
    onError: (e) => toast.fromError(e),
    onSettled: () => invalidatePlanning(qc, projectId),
  });
}

export function useDeleteTask(projectId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: ID) => tasksApi.remove(id),
    onSuccess: () => toast.success('Task deleted'),
    onError: (e) => toast.fromError(e),
    onSettled: () => invalidatePlanning(qc, projectId),
  });
}

export function useMoveTask(projectId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: ID; body: TaskMoveRequest }) => tasksApi.move(id, body),
    onError: (e) => toast.fromError(e),
    onSettled: () => invalidatePlanning(qc, projectId),
  });
}

export function useCreateDependency(projectId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DependencyInput) => dependenciesApi.create(body),
    onSuccess: () => toast.success('Dependency added'),
    onError: (e) => toast.fromError(e, 'Could not add dependency'),
    onSettled: () => invalidatePlanning(qc, projectId),
  });
}

export function useDeleteDependency(projectId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: ID) => dependenciesApi.remove(id),
    onSuccess: () => toast.success('Dependency removed'),
    onError: (e) => toast.fromError(e),
    onSettled: () => invalidatePlanning(qc, projectId),
  });
}
