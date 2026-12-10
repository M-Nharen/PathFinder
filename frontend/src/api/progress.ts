import { http } from './client';
import type { ID, ISODate, ProgressEntry, ProgressLog, ProgressPutResponse, WeekProgressResponse } from './types';

export const progressApi = {
  week: (week_start: ISODate) => http.get<WeekProgressResponse>('/progress/week', { week_start }),
  save: (entries: ProgressEntry[]) => http.put<ProgressPutResponse>('/progress', entries),
  history: (taskId: ID) => http.get<ProgressLog[]>(`/tasks/${taskId}/progress-history`),
};
