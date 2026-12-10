import { http } from './client';
import type { ChangePasswordRequest, LoginRequest, MeResponse } from './types';

export const authApi = {
  login: (body: LoginRequest) => http.post<MeResponse>('/auth/login', body),
  logout: () => http.post<void>('/auth/logout'),
  me: () => http.get<MeResponse>('/auth/me'),
  changePassword: (body: ChangePasswordRequest) => http.post<void>('/auth/change-password', body),
};
