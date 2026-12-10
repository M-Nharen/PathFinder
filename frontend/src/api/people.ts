import { http } from './client';
import type { ID, ISODate, Person, PersonInput, PersonSchedule, PersonSummary, WorkloadResponse } from './types';

export const peopleApi = {
  list: () => http.get<Person[]>('/people'),
  get: (id: ID) => http.get<Person>(`/people/${id}`),
  create: (body: PersonInput) => http.post<Person>('/people', body),
  update: (id: ID, body: Partial<PersonInput>) => http.patch<Person>(`/people/${id}`, body),
  remove: (id: ID) => http.del(`/people/${id}`),
  schedule: (id: ID, from: ISODate, to: ISODate) => http.get<PersonSchedule>(`/people/${id}/schedule`, { from, to }),
  summary: (id: ID) => http.get<PersonSummary>(`/people/${id}/summary`),
};

export const workloadApi = {
  get: (from: ISODate, to: ISODate) => http.get<WorkloadResponse>('/workload', { from, to }),
};
