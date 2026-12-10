import { downloadFile, downloadUrl, http } from './client';
import type { GanttResponse, ID, Project, ProjectInput, RescheduleResponse, TaskRow } from './types';

export const projectsApi = {
  list: () => http.get<Project[]>('/projects'),
  get: (id: ID) => http.get<Project>(`/projects/${id}`),
  create: (body: ProjectInput) => http.post<Project>('/projects', body),
  update: (id: ID, body: Partial<ProjectInput>) => http.patch<Project>(`/projects/${id}`, body),
  remove: (id: ID) => http.del(`/projects/${id}`),
  tasks: (id: ID) => http.get<TaskRow[]>(`/projects/${id}/tasks`),
  gantt: (id: ID) => http.get<GanttResponse>(`/projects/${id}/gantt`),
  reschedule: (id: ID) => http.post<RescheduleResponse>(`/projects/${id}/reschedule`),
  exportXlsxUrl: (id: ID) => downloadUrl(`/reports/project/${id}/export.xlsx`),
  exportXlsx: (id: ID, filename = `project-${id}.xlsx`) => downloadFile(`/reports/project/${id}/export.xlsx`, filename),
};
