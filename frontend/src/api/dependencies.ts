import { http } from './client';
import type { Dependency, DependencyInput, ID } from './types';

export const dependenciesApi = {
  create: (body: DependencyInput) => http.post<Dependency>('/dependencies', body),
  remove: (id: ID) => http.del(`/dependencies/${id}`),
};
