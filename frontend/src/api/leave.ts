import { http } from './client';
import type { ID, ISODate, Leave, LeaveBalance, LeaveInput, LeaveQuotaInput, LeaveType, LeaveTypeInput } from './types';

export const leaveTypesApi = {
  list: () => http.get<LeaveType[]>('/leave-types'),
  create: (body: LeaveTypeInput) => http.post<LeaveType>('/leave-types', body),
  update: (id: ID, body: Partial<LeaveTypeInput>) => http.patch<LeaveType>(`/leave-types/${id}`, body),
  remove: (id: ID) => http.del(`/leave-types/${id}`),
};

export const leaveApi = {
  list: (params: { person_id?: ID; from?: ISODate; to?: ISODate } = {}) => http.get<Leave[]>('/leave', params),
  create: (body: LeaveInput) => http.post<Leave>('/leave', body),
  update: (id: ID, body: Partial<LeaveInput>) => http.patch<Leave>(`/leave/${id}`, body),
  remove: (id: ID) => http.del(`/leave/${id}`),
  balances: (year: number) => http.get<LeaveBalance[]>('/leave/balances', { year }),
  setQuota: (body: LeaveQuotaInput) => http.put<LeaveBalance>('/leave-quotas', body),
};
