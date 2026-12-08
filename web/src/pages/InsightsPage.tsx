import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CaretDown,
  CaretUp,
  Check,
  DownloadSimple,
  Info,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyWorkspace } from '../components/EmptyWorkspace';
import {
  ApiError,
  exportReportUrl,
  fetchInsights,
  generateAiReport,
  generateReportAudio,
  saveBudgets,
} from '../lib/api';
import { getCategoryColor, getCategoryMeta } from '../lib/categories';
import { formatDate, formatInr, formatPct, sanitizeDashes } from '../lib/format';
import { useWorkspace } from '../state/workspace';
import type { AiReport, AudioMeta, InsightsData } from '../types/api';

function compactInrTick(value: number): string {
  if (value >= 100000) return `\u20B9${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `\u20B9${(value / 1000).toFixed(0)}k`;
  return `\u20B9${value}`;
}

export function InsightsPage() {
  const { state, theme, pushToast } = useWorkspace();

  const [selectedMonth, setSelectedMonth] = useState('');
  const [data, setData] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [budgetEditorOpen, setBudgetEditorOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState<Record<string, string>>({});
  const [savingBudgets, setSavingBudgets] = useState(false);

  const [language, setLanguage] = useState('en');
  const [includeGoals, setIncludeGoals] = useState(true);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [localReports, setLocalReports] = useState<Record<string, AiReport>>({});

  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [localAudio, setLocalAudio] = useState<Record<string, AudioMeta>>({});

  const defaultMonth = state?.months[0]?.key ?? '';

  useEffect(() => {
    setSelectedMonth(defaultMonth);
    setLocalReports({});
    setLocalAudio({});
    setReportError(null);
    setAudioError(null);
  }, [defaultMonth, state?.row_count]);

  const loadInsights = useCallback(
    async (monthKey?: string) => {
      if (!state?.loaded) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchInsights(monthKey || undefined);
        setData(res);
        if (!monthKey && res.month) {
          setSelectedMonth(res.month);
        }
        const nextDraft: Record<string, string> = {};
        for (const cat of res.spendable_categories) {
          const val = res.budgets[cat];
          nextDraft[cat] = val ? String(Math.round(val)) : '';
        }
        setBudgetDraft(nextDraft);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to load insights.');
      } finally {
        setLoading(false);
      }
    },
    [state?.loaded],
  );

  useEffect(() => {
    if (state?.loaded) {
      void loadInsights(selectedMonth || undefined);
    }
  }, [state?.loaded, state?.row_count, state?.model.n_corrections, selectedMonth, loadInsights]);

  const activeMonth = selectedMonth || data?.month || '';
  const reportKey = `${activeMonth}:${language}`;
  const activeReport: AiReport | null =
    localReports[reportKey] ?? data?.cached_reports[language] ?? null;
  const activeAudio: AudioMeta | null =
    localAudio[reportKey] ?? data?.cached_audio[language] ?? null;

  const forecastChartRows = useMemo(() => {
    if (!data?.forecast.available) return [];
    return data.forecast.series.map((item) => ({
      label: item.is_predicted ? `${item.month} (pred.)` : item.month,
      ...item.totals,
    }));
  }, [data?.forecast]);

  if (!state?.loaded) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <EmptyWorkspace sectionTitle="Insights" />
      </div>
    );
  }

  const handleSaveBudgets = async () => {
    if (!data) return;
    setSavingBudgets(true);
    try {
      const payload: Record<string, number> = {};
      for (const cat of data.spendable_categories) {
        const raw = budgetDraft[cat]?.trim() ?? '';
        const parsed = raw === '' ? 0 : Number(raw);
        if (Number.isNaN(parsed) || parsed < 0) {
          pushToast(`Budget for ${cat} must be a non-negative number.`, 'error');
          setSavingBudgets(false);
          return;
        }
        payload[cat] = parsed;
      }
      await saveBudgets(payload);
      pushToast('Monthly budgets saved.', 'success');
      setBudgetEditorOpen(false);
      await loadInsights(activeMonth);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Could not save budgets.', 'error');
    } finally {
      setSavingBudgets(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!activeMonth) return;
    setGeneratingReport(true);
    setReportError(null);
    setAudioError(null);
    try {
      const res = await generateAiReport(activeMonth, language, includeGoals);
      setLocalReports((prev) => ({ ...prev, [reportKey]: res }));
      setLocalAudio((prev) => {
        const next = { ...prev };
        delete next[reportKey];
        return next;
      });
      pushToast('AI monthly report generated.', 'success');
    } catch (err) {
      setReportError(err instanceof ApiError ? err.message : 'Could not generate AI report.');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleGenerateAudio = async () => {
    if (!activeMonth) return;
    setGeneratingAudio(true);
    setAudioError(null);
    try {
      const res = await generateReportAudio(activeMonth, language);
      setLocalAudio((prev) => ({ ...prev, [reportKey]: res }));
    } catch (err) {
      setAudioError(err instanceof ApiError ? err.message : 'Could not generate report audio.');
    } finally {
      setGeneratingAudio(false);
    }
  };

  const gridColor = theme === 'dark' ? '#1B2942' : '#E2E7EF';
  const tickColor = theme === 'dark' ? '#9BAAC2' : '#4A5568';
  const tooltipStyle = {
    backgroundColor: 'var(--chart-tooltip-bg)',
    borderColor: 'var(--border)',
    borderRadius: '0.375rem',
    color: 'var(--ink)',
    fontSize: '0.875rem',
  };

  const languageEntries = Object.entries(state.languages);

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
            Insights
          </h1>
          <p className="mt-1.5 text-base text-[var(--ink-muted)]">
            Anomalies, recurring bills, monthly budgets, category forecasts, and optional AI
            summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {state.months.length > 0 && (
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink-muted)]">
              <span>Month</span>
              <select
                value={activeMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  setReportError(null);
                  setAudioError(null);
                }}
                className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
              >
                {state.months.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {activeMonth && (
            <a
              href={exportReportUrl(activeMonth, language)}
              download
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--subtle)]"
            >
              <DownloadSimple size={16} weight="regular" />
              Download monthly report
            </a>
          )}
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3.5 text-sm text-[var(--ink)]"
        >
          <WarningCircle size={18} weight="regular" className="shrink-0 text-[var(--danger)]" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-8 border-t border-[var(--border)] pt-10">
          <div className="h-44 animate-pulse rounded-md bg-[var(--subtle)]" />
          <div className="h-56 animate-pulse rounded-md bg-[var(--subtle)]" />
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-10 border-t border-[var(--border)] pt-10 xl:grid-cols-12 xl:gap-0 xl:divide-x xl:divide-[var(--border)]">
            <section className="xl:col-span-6 xl:pr-8">
              <div className="mb-5 flex items-baseline justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Unusual spends
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    Isolation Forest checks amount, category, and day of week.
                  </p>
                </div>
                <span className="font-num shrink-0 text-sm text-[var(--ink-muted)]">
                  {data.unusual.length} flagged
                </span>
              </div>

              {data.unusual.length === 0 ? (
                <p className="rounded-md bg-[var(--subtle)] px-5 py-4 text-base text-[var(--ink-muted)]">
                  Nothing unusual found (or too few transactions to establish a baseline).
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-sm font-medium text-[var(--ink-muted)]">
                        <th className="pb-3 pr-3">Date</th>
                        <th className="pb-3 pr-3">Merchant</th>
                        <th className="pb-3 pr-3 text-right">Amount</th>
                        <th className="pb-3">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.unusual.map((row, idx) => {
                        const meta = getCategoryMeta(row.category);
                        const IconComp = meta.icon;
                        return (
                          <tr key={`${row.date}-${row.merchant}-${idx}`}>
                            <td className="font-num whitespace-nowrap py-3.5 pr-3 text-sm text-[var(--ink-muted)]">
                              {formatDate(row.date)}
                            </td>
                            <td className="py-3.5 pr-3">
                              <p className="text-base font-medium text-[var(--ink)]">
                                {row.merchant}
                              </p>
                              <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                                <IconComp
                                  size={14}
                                  weight="regular"
                                  style={{ color: getCategoryColor(row.category, theme) }}
                                />
                                {row.category}
                              </span>
                            </td>
                            <td className="font-num whitespace-nowrap py-3.5 pr-3 text-right text-base font-medium text-[var(--ink)]">
                              {formatInr(row.amount)}
                            </td>
                            <td className="py-3.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                              {sanitizeDashes(row.reason)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="border-t border-[var(--border)] pt-10 xl:col-span-6 xl:border-t-0 xl:pt-0 xl:pl-8">
              <div className="mb-5 flex items-baseline justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Recurring subscriptions
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    Same merchant, steady amount, roughly 30 days apart (3+ payments).
                  </p>
                </div>
                {data.subscriptions.items.length > 0 && (
                  <span className="font-display font-num shrink-0 text-xl font-semibold text-[var(--ink)]">
                    {formatInr(data.subscriptions.monthly_total)}/mo
                  </span>
                )}
              </div>

              {data.subscriptions.items.length === 0 ? (
                <p className="rounded-md bg-[var(--subtle)] px-5 py-4 text-base text-[var(--ink-muted)]">
                  No recurring monthly payments detected in this statement.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-sm font-medium text-[var(--ink-muted)]">
                        <th className="pb-3 pr-3">Merchant</th>
                        <th className="pb-3 pr-3 text-right">Monthly</th>
                        <th className="pb-3 pr-3 text-right">Count</th>
                        <th className="pb-3 pr-3">Last paid</th>
                        <th className="pb-3">Next due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.subscriptions.items.map((item, idx) => {
                        const meta = getCategoryMeta(item.category);
                        const IconComp = meta.icon;
                        return (
                          <tr key={`${item.merchant}-${idx}`}>
                            <td className="py-3.5 pr-3">
                              <p className="text-base font-medium text-[var(--ink)]">
                                {item.merchant}
                              </p>
                              <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                                <IconComp
                                  size={14}
                                  weight="regular"
                                  style={{ color: getCategoryColor(item.category, theme) }}
                                />
                                {item.category}
                              </span>
                            </td>
                            <td className="font-num whitespace-nowrap py-3.5 pr-3 text-right text-base font-medium text-[var(--ink)]">
                              {formatInr(item.monthly_amount)}
                            </td>
                            <td className="font-num whitespace-nowrap py-3.5 pr-3 text-right text-sm text-[var(--ink-muted)]">
                              {item.payments}
                            </td>
                            <td className="font-num whitespace-nowrap py-3.5 pr-3 text-sm text-[var(--ink-muted)]">
                              {formatDate(item.last_paid)}
                            </td>
                            <td className="font-num whitespace-nowrap py-3.5 text-sm text-[var(--ink-muted)]">
                              {formatDate(item.next_due)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section className="border-t border-[var(--border)] pt-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Monthly budgets
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  Track category limits for the selected month. Set 0 to remove a limit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBudgetEditorOpen((prev) => !prev)}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--subtle)]"
              >
                <SlidersHorizontal size={15} weight="regular" />
                {budgetEditorOpen ? 'Hide budget editor' : 'Set monthly budgets'}
                {budgetEditorOpen ? (
                  <CaretUp size={14} weight="regular" />
                ) : (
                  <CaretDown size={14} weight="regular" />
                )}
              </button>
            </div>

            {budgetEditorOpen && (
              <div className="mt-6 space-y-5 rounded-md bg-[var(--subtle)] p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.spendable_categories.map((cat) => (
                    <label key={cat} className="space-y-1.5">
                      <span className="block text-sm font-medium text-[var(--ink-muted)]">
                        {cat} (₹)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={budgetDraft[cat] ?? ''}
                        onChange={(e) =>
                          setBudgetDraft((prev) => ({ ...prev, [cat]: e.target.value }))
                        }
                        placeholder="0"
                        className="font-num h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] transition-colors focus:border-[var(--accent)]"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingBudgets}
                    onClick={() => void handleSaveBudgets()}
                    className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    <Check size={16} weight="regular" />
                    {savingBudgets ? 'Saving...' : 'Save budgets'}
                  </button>
                </div>
              </div>
            )}

            {data.budget_status.length === 0 ? (
              <p className="mt-6 rounded-md bg-[var(--subtle)] px-5 py-4 text-base text-[var(--ink-muted)]">
                No monthly budgets set yet. Select "Set monthly budgets" above to configure limits.
              </p>
            ) : (
              <div className="mt-6 divide-y divide-[var(--border)]">
                {data.budget_status.map((row) => {
                  const clamped = Math.min(row.pct, 100);
                  const barColor =
                    row.status === 'over'
                      ? 'bg-[var(--danger)]'
                      : row.status === 'warning'
                        ? 'bg-[var(--warning)]'
                        : 'bg-[var(--positive)]';
                  const statusTone =
                    row.status === 'over'
                      ? 'text-[var(--danger)]'
                      : row.status === 'warning'
                        ? 'text-[var(--warning)]'
                        : 'text-[var(--positive)]';

                  return (
                    <div key={row.category} className="py-5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="text-base font-medium text-[var(--ink)]">
                            {row.category}
                          </span>
                          {row.status === 'over' && (
                            <span className="inline-flex rounded-full border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-2.5 py-0.5 text-sm font-medium text-[var(--danger)]">
                              Over budget
                            </span>
                          )}
                        </div>
                        <span className="font-num text-sm text-[var(--ink-muted)]">
                          <strong className="font-semibold text-[var(--ink)]">
                            {formatInr(row.spent)}
                          </strong>{' '}
                          of {formatInr(row.budget)}{' '}
                          <span className={`ml-1 font-semibold ${statusTone}`}>
                            ({Math.round(row.pct)}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--subtle)]">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
                          style={{ width: `${clamped}%` }}
                        />
                      </div>
                      {row.status === 'over' && (
                        <p className="mt-2.5 flex items-center gap-1.5 text-sm text-[var(--danger)]">
                          <WarningCircle size={15} weight="regular" />
                          {row.category} is over budget by {formatInr(row.spent - row.budget)}.
                        </p>
                      )}
                      {row.status === 'warning' && (
                        <p className="mt-2.5 flex items-center gap-1.5 text-sm text-[var(--warning)]">
                          <Warning size={15} weight="regular" />
                          {row.category} has used {Math.round(row.pct)}% of its monthly budget.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="border-t border-[var(--border)] pt-10">
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                Spending forecast
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Next month predicted per category using Linear Regression across complete past
                months.
              </p>
            </div>

            {!data.forecast.available ? (
              <p className="rounded-md bg-[var(--subtle)] px-5 py-4 text-base text-[var(--ink-muted)]">
                Need at least 3 complete months of spending to generate a forecast.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-8">
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={forecastChartRows}
                        margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fill: tickColor, fontSize: 13 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={compactInrTick}
                          tick={{ fill: tickColor, fontSize: 13 }}
                          axisLine={false}
                          tickLine={false}
                          width={58}
                        />
                        <Tooltip
                          cursor={{ fill: 'var(--accent-soft)' }}
                          contentStyle={tooltipStyle}
                          formatter={(val: number, name: string) => [formatInr(val), name]}
                        />
                        {data.forecast.categories.map((cat) => (
                          <Bar
                            key={cat}
                            dataKey={cat}
                            stackId="forecast"
                            fill={getCategoryColor(cat, theme)}
                            maxBarSize={48}
                            animationDuration={300}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-4">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-sm font-medium text-[var(--ink-muted)]">
                        <th className="pb-3 pr-3">Category</th>
                        <th className="pb-3 text-right">
                          {data.forecast.next_month_label ?? 'Predicted'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.forecast.breakdown.map((row) => (
                        <tr key={row.category}>
                          <td className="py-3 pr-3">
                            <span className="inline-flex items-center gap-2 text-sm text-[var(--ink)]">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: getCategoryColor(row.category, theme),
                                }}
                              />
                              {row.category}
                            </span>
                          </td>
                          <td className="font-num py-3 text-right text-sm font-medium text-[var(--ink)]">
                            {formatInr(row.predicted)}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t border-[var(--border-strong)] font-semibold">
                        <td className="py-3.5 pr-3 text-base text-[var(--ink)]">Total</td>
                        <td className="font-num py-3.5 text-right text-base text-[var(--accent)]">
                          {formatInr(data.forecast.total_predicted)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="mt-4 text-sm text-[var(--ink-muted)]">
                    This is an estimate based on past trends, not a guarantee.
                    {data.forecast.dropped_partial
                      ? ' The final month is incomplete, so it was excluded from the fit.'
                      : ''}
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="border-t border-[var(--border)] pt-10">
            <div>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                AI monthly report & speech
              </h2>
              <p className="mt-1 max-w-[65ch] text-sm text-[var(--ink-muted)]">
                Only rounded totals, percentages, and counts are sent to Gemini. Never merchant
                names or transaction descriptions.
              </p>
            </div>

            {!state.has_gemini_key && (
              <div className="mt-5 flex items-start gap-2.5 rounded-md border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-4 py-3.5 text-sm text-[var(--ink)]">
                <Info size={18} weight="regular" className="mt-0.5 shrink-0 text-[var(--warning)]" />
                <span>
                  GEMINI_API_KEY is not configured in the local environment. Add it to your .env
                  file to enable AI summaries and voice readouts.
                </span>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="Report language"
                className="inline-flex h-10 items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5"
              >
                {languageEntries.map(([code, label]) => {
                  const active = language === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setLanguage(code);
                        setReportError(null);
                        setAudioError(null);
                      }}
                      className={`h-full rounded-sm px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {sanitizeDashes(label)}
                    </button>
                  );
                })}
              </div>

              <label className="flex items-center gap-2 text-sm text-[var(--ink-muted)]">
                <input
                  type="checkbox"
                  checked={includeGoals}
                  onChange={(e) => setIncludeGoals(e.target.checked)}
                  className="h-4 w-4 rounded-sm accent-[var(--accent)]"
                />
                <span>Include savings goal status (numbers only, no goal names)</span>
              </label>

              <button
                type="button"
                disabled={generatingReport || !activeMonth}
                onClick={() => void handleGenerateReport()}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Sparkle size={16} weight="regular" />
                {generatingReport ? 'Generating report...' : 'Generate AI report'}
              </button>
            </div>

            {reportError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3.5 text-sm text-[var(--ink)]"
              >
                <WarningCircle
                  size={18}
                  weight="regular"
                  className="mt-0.5 shrink-0 text-[var(--danger)]"
                />
                <span>{reportError}</span>
              </div>
            )}

            {activeReport && (
              <div className="mt-8 space-y-6 rounded-md border border-[var(--border)] bg-[var(--surface)] p-6">
                <p className="max-w-[65ch] text-base leading-relaxed text-[var(--ink)]">
                  {sanitizeDashes(activeReport.summary)}
                </p>

                {activeReport.tips.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-[var(--ink)]">Actionable tips</h3>
                    <ul className="max-w-[65ch] space-y-2.5">
                      {activeReport.tips.map((tip, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 text-base leading-relaxed text-[var(--ink)]"
                        >
                          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                          <span>{sanitizeDashes(tip)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="border-t border-[var(--border)] pt-5">
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      disabled={generatingAudio}
                      onClick={() => void handleGenerateAudio()}
                      className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--subtle)] disabled:opacity-50"
                    >
                      <SpeakerHigh size={16} weight="regular" />
                      {generatingAudio ? 'Generating audio...' : 'Listen to report'}
                    </button>
                    <span className="text-sm text-[var(--ink-muted)]">
                      Sends only the report text above to Gemini text-to-speech.
                    </span>
                  </div>

                  {audioError && (
                    <div
                      role="alert"
                      className="mt-4 flex items-start gap-2 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--ink)]"
                    >
                      <WarningCircle
                        size={17}
                        weight="regular"
                        className="mt-0.5 shrink-0 text-[var(--danger)]"
                      />
                      <span>{audioError}</span>
                    </div>
                  )}

                  {activeAudio && (
                    <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                      <audio
                        controls
                        src={activeAudio.audio_url}
                        className="h-10 w-full max-w-md"
                      />
                      <a
                        href={activeAudio.audio_url}
                        download={activeAudio.filename}
                        className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--subtle)]"
                      >
                        <DownloadSimple size={15} weight="regular" />
                        Download WAV ({formatPct(activeAudio.seconds, 0).replace('%', 's')})
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
