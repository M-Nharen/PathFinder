import { http } from './client';
import type { CalendarGroup, CalendarGroupInput, Holiday, HolidayImportResult, HolidayInput, ID } from './types';

export const groupsApi = {
  list: () => http.get<CalendarGroup[]>('/groups'),
  create: (body: CalendarGroupInput) => http.post<CalendarGroup>('/groups', body),
  update: (id: ID, body: Partial<CalendarGroupInput>) => http.patch<CalendarGroup>(`/groups/${id}`, body),
  remove: (id: ID) => http.del(`/groups/${id}`),
  setMembers: (id: ID, person_ids: ID[]) => http.post<CalendarGroup>(`/groups/${id}/members`, { person_ids }),
};

export const holidaysApi = {
  list: (params: { group_id?: ID; year?: number } = {}) => http.get<Holiday[]>('/holidays', params),
  create: (body: HolidayInput) => http.post<Holiday>('/holidays', body),
  remove: (id: ID) => http.del(`/holidays/${id}`),
  /** Upload a CSV (date,name) or .ics file into a group. */
  import: (file: File, group_id: ID) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('group_id', String(group_id));
    return http.post<HolidayImportResult>('/holidays/import', fd, { group_id });
  },
};
