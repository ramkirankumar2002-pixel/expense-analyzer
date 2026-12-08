export type PageId =
  | 'landing'
  | 'dashboard'
  | 'transactions'
  | 'insights'
  | 'goals'
  | 'model';

export interface MonthOption {
  key: string;
  label: string;
}

export interface RetrainResult {
  before: {
    hybrid: number;
    ml_only: number;
  };
  after: {
    hybrid: number;
    ml_only: number;
  };
  clean_accuracy: number;
  n_corrections: number;
}

export interface ModelInfo {
  name: string;
  n_corrections: number;
  scores: {
    hybrid: number;
    ml_only: number;
  };
  retrain_result: RetrainResult | null;
}

export interface UploadSummary {
  files: [string, number][];
  duplicates_removed: number;
  self_transfers: number;
}

export interface AppState {
  loaded: boolean;
  source_mode: 'none' | 'sample' | 'upload';
  sources: string[];
  upload_summary: UploadSummary | null;
  months: MonthOption[];
  categories: string[];
  credit_labels: string[];
  self_transfer_label: string;
  has_self_transfers: boolean;
  date_bounds: { min: string; max: string } | null;
  amount_max: number;
  row_count: number;
  model: ModelInfo;
  languages: Record<string, string>;
  has_gemini_key: boolean;
}

export interface UploadPreviewLabel {
  filename: string;
  default_label: string;
}

export interface MissingColumnPayload {
  code: 'missing_column';
  file: string;
  message: string;
  columns: string[];
}

export interface DashboardSummary {
  spent: number;
  transfers: number;
  income: number;
  savings: number;
  savings_pct: number | null;
}

export interface DashboardMom {
  spent: number | null;
  transfers: number | null;
  income: number | null;
  savings: number | null;
  savings_pct: number | null;
}

export interface DashboardData {
  summary: DashboardSummary;
  mom: DashboardMom;
  categories: {
    category: string;
    amount: number;
    pct: number;
  }[];
  monthly: {
    month_key: string;
    label: string;
    amount: number;
  }[];
  top_merchants: {
    merchant: string;
    amount: number;
    count: number;
  }[];
  biggest_transactions: {
    date: string;
    merchant: string;
    amount: number;
    category: string;
  }[];
  has_self_transfers: boolean;
}

export interface TransactionRow {
  id: number;
  date: string;
  merchant: string;
  description: string;
  type: 'debit' | 'credit';
  amount: number;
  category: string;
  source: string;
  editable: boolean;
}

export interface TransactionsData {
  total_count: number;
  filtered_count: number;
  totals: {
    spent: number;
    transfers: number;
    income: number;
  };
  rows: TransactionRow[];
}

export interface TransactionFilters {
  source?: string;
  search?: string;
  start?: string;
  end?: string;
  categories?: string[];
  min_amount?: number | null;
  max_amount?: number | null;
}

export interface SaveCorrectionsResponse {
  saved: number;
  ignored: number;
  state: AppState;
}

export interface AiReport {
  summary: string;
  tips: string[];
  language: string;
}

export interface AudioMeta {
  seconds: number;
  filename: string;
  audio_url: string;
}

export interface BudgetStatusRow {
  category: string;
  budget: number;
  spent: number;
  pct: number;
  status: 'ok' | 'warning' | 'over';
}

export interface ForecastSeriesItem {
  month: string;
  is_predicted: boolean;
  totals: Record<string, number>;
  total: number;
}

export interface InsightsData {
  month: string;
  months: MonthOption[];
  unusual: {
    date: string;
    merchant: string;
    category: string;
    amount: number;
    reason: string;
  }[];
  subscriptions: {
    monthly_total: number;
    items: {
      merchant: string;
      category: string;
      monthly_amount: number;
      payments: number;
      last_paid: string;
      next_due: string;
    }[];
  };
  budgets: Record<string, number>;
  budget_status: BudgetStatusRow[];
  spendable_categories: string[];
  forecast: {
    available: boolean;
    dropped_partial: boolean;
    next_month_label: string | null;
    categories: string[];
    series: ForecastSeriesItem[];
    breakdown: {
      category: string;
      predicted: number;
    }[];
    total_predicted: number;
  };
  cached_reports: Record<string, AiReport>;
  cached_audio: Record<string, AudioMeta>;
}

export interface GoalCut {
  category: string;
  current: number;
  cut: number;
  new_amount: number;
  text: string;
}

export interface GoalItem {
  id: string;
  name: string;
  target: number;
  target_date: string;
  saved: number;
  evaluation: {
    status: 'On track' | 'Slightly behind' | 'Off track';
    progress: number;
    months_left: number;
    needed: number;
    savings: number;
    remaining: number;
    gap: number;
    reached: boolean;
    date_passed: boolean;
    reach_date_label: string;
  };
  cuts: GoalCut[];
  uncovered: number;
}

export interface GoalsData {
  recent_savings: {
    savings: number;
    months: string[];
    period_label: string;
    spend_by_category: Record<string, number>;
  };
  total_needed: number;
  combined_warning: string | null;
  goals: GoalItem[];
}

export interface CreateGoalInput {
  name: string;
  target: number;
  target_date: string;
  saved: number;
}
