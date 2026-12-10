import { http } from './client';
import type { ID, ISODate, Loan, LoanInput, LoanSummary } from './types';

export const loansApi = {
  list: (params: { person_id?: ID; from?: ISODate; to?: ISODate } = {}) => http.get<Loan[]>('/loans', params),
  create: (body: LoanInput) => http.post<Loan>('/loans', body),
  update: (id: ID, body: Partial<LoanInput>) => http.patch<Loan>(`/loans/${id}`, body),
  remove: (id: ID) => http.del(`/loans/${id}`),
  summary: (from: ISODate, to: ISODate) => http.get<LoanSummary>('/loans/summary', { from, to }),
};
