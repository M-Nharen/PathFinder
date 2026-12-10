import { http } from './client';
import type { ID, ProgressLog, Task, TaskInput, TaskMoveRequest, TaskPatch } from './types';

export const tasksApi = {
  create: (body: TaskInput) => http.post<Task>('/tasks', body),
  update: (id: ID, body: TaskPatch) => http.patch<Task>(`/tasks/${id}`, body),
  remove: (id: ID) => http.del(`/tasks/${id}`),
  move: (id: ID, body: TaskMoveRequest) => http.post<Task>(`/tasks/${id}/move`, body),
  progressHistory: (id: ID) => http.get<ProgressLog[]>(`/tasks/${id}/progress-history`),
};
