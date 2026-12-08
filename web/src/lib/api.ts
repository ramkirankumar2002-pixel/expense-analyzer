import type {
  AiReport,
  AppState,
  AudioMeta,
  CreateGoalInput,
  DashboardData,
  GoalsData,
  InsightsData,
  ModelInfo,
  SaveCorrectionsResponse,
  TransactionFilters,
  TransactionsData,
  UploadPreviewLabel,
} from '../types/api';

export class ApiError extends Error {
  status: number;
  code?: string;
  file?: string | null;
  columns?: string[];

  constructor(
    message: string,
    status: number,
    options?: { code?: string; file?: string | null; columns?: string[] },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.file = options?.file;
    this.columns = options?.columns;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const message =
      (data && (data.message || data.error)) ||
      `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, {
      code: data?.code,
      file: data?.file,
      columns: Array.isArray(data?.columns) ? data.columns : undefined,
    });
  }

  return data as T;
}

export function fetchState(): Promise<AppState> {
  return requestJson<AppState>('/api/state');
}

export function loadSample(): Promise<AppState> {
  return requestJson<AppState>('/api/sample', { method: 'POST' });
}

export async function previewLabels(files: File[]): Promise<UploadPreviewLabel[]> {
  const form = new FormData();
  for (const file of files) {
    form.append('files', file);
  }
  const res = await requestJson<{ labels: UploadPreviewLabel[] }>('/api/upload/preview-labels', {
    method: 'POST',
    body: form,
  });
  return res.labels;
}

export function uploadStatements(
  files: File[],
  labels?: string[],
  descriptionColumns?: Record<string, string>,
): Promise<AppState> {
  const form = new FormData();
  for (const file of files) {
    form.append('files', file);
  }
  if (labels && labels.length > 0) {
    form.append('labels', JSON.stringify(labels));
  }
  if (descriptionColumns && Object.keys(descriptionColumns).length > 0) {
    form.append('description_columns', JSON.stringify(descriptionColumns));
  }
  return requestJson<AppState>('/api/upload', {
    method: 'POST',
    body: form,
  });
}

export function fetchDashboard(source?: string): Promise<DashboardData> {
  const qs = source ? `?source=${encodeURIComponent(source)}` : '';
  return requestJson<DashboardData>(`/api/dashboard${qs}`);
}

export function fetchTransactions(params: TransactionFilters): Promise<TransactionsData> {
  const searchParams = new URLSearchParams();
  if (params.source) searchParams.set('source', params.source);
  if (params.search && params.search.trim()) searchParams.set('search', params.search.trim());
  if (params.start) searchParams.set('start', params.start);
  if (params.end) searchParams.set('end', params.end);
  if (params.categories && params.categories.length > 0) {
    searchParams.set('categories', params.categories.join(','));
  }
  if (params.min_amount !== undefined && params.min_amount !== null) {
    searchParams.set('min_amount', String(params.min_amount));
  }
  if (params.max_amount !== undefined && params.max_amount !== null) {
    searchParams.set('max_amount', String(params.max_amount));
  }
  const query = searchParams.toString();
  return requestJson<TransactionsData>(`/api/transactions${query ? `?${query}` : ''}`);
}

export function saveCorrections(
  updates: { id: number; category: string }[],
): Promise<SaveCorrectionsResponse> {
  return requestJson<SaveCorrectionsResponse>('/api/corrections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates }),
  });
}

export function fetchInsights(month?: string): Promise<InsightsData> {
  const qs = month ? `?month=${encodeURIComponent(month)}` : '';
  return requestJson<InsightsData>(`/api/insights${qs}`);
}

export function saveBudgets(budgets: Record<string, number>): Promise<{ budgets: Record<string, number> }> {
  return requestJson<{ budgets: Record<string, number> }>('/api/budgets', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ budgets }),
  });
}

export function generateAiReport(
  month: string,
  language: string,
  includeGoals: boolean,
): Promise<AiReport> {
  return requestJson<AiReport>('/api/insights/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ month, language, include_goals: includeGoals }),
  });
}

export function generateReportAudio(month: string, language: string): Promise<AudioMeta> {
  return requestJson<AudioMeta>('/api/insights/audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ month, language }),
  });
}

export function exportReportUrl(month: string, language: string): string {
  return `/api/export/${encodeURIComponent(month)}?language=${encodeURIComponent(language)}`;
}

export function fetchGoals(): Promise<GoalsData> {
  return requestJson<GoalsData>('/api/goals');
}

export function createGoal(input: CreateGoalInput): Promise<GoalsData> {
  return requestJson<GoalsData>('/api/goals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function updateGoalSaved(id: string, saved: number): Promise<GoalsData> {
  return requestJson<GoalsData>(`/api/goals/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saved }),
  });
}

export function deleteGoal(id: string): Promise<GoalsData> {
  return requestJson<GoalsData>(`/api/goals/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function retrainModel(): Promise<ModelInfo> {
  return requestJson<ModelInfo>('/api/model/retrain', { method: 'POST' });
}
