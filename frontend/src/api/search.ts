import { http } from './client';
import type { SearchResponse } from './types';

export const searchApi = {
  search: (q: string, signal?: AbortSignal) => http.get<SearchResponse>('/search', { q }, signal),
};
