import { downloadFile, downloadUrl, http } from './client';
import type { ID, PortfolioReport, ProjectReport } from './types';

export const reportsApi = {
  portfolio: () => http.get<PortfolioReport>('/reports/portfolio'),
  project: (id: ID) => http.get<ProjectReport>(`/reports/project/${id}`),
  exportUrl: (id: ID) => downloadUrl(`/reports/project/${id}/export.xlsx`),
  exportXlsx: (id: ID, filename = `pathfinder-report-${id}.xlsx`) => downloadFile(`/reports/project/${id}/export.xlsx`, filename),
};
