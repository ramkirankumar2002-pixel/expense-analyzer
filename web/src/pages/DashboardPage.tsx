import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyWorkspace } from '../components/EmptyWorkspace';
import { ApiError, fetchDashboard } from '../lib/api';
import { getCategoryColor, getCategoryMeta } from '../lib/categories';
import { formatDate, formatInr, formatPct } from '../lib/format';
import { useWorkspace } from '../state/workspace';
import type { DashboardData } from '../types/api';

interface DeltaReadoutProps {
  value: number | null;
  unit?: '%' | ' pts';
  invert?: boolean;
}

function DeltaReadout({ value, unit = '%', invert = false }: DeltaReadoutProps) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return (
      <span className="font-num inline-flex items-center gap-1 text-sm text-[var(--ink-muted)]">
        <Minus size={14} weight="regular" />
        No prior month
      </span>
    );
  }
  const rounded = Math.abs(value).toFixed(1);
  const isUp = value > 0.05;
  const isDown = value < -0.05;

  let toneClass = 'text-[var(--ink-muted)]';
  if (isUp) {
    toneClass = invert ? 'text-[var(--danger)]' : 'text-[var(--positive)]';
  } else if (isDown) {
    toneClass = invert ? 'text-[var(--positive)]' : 'text-[var(--danger)]';
  }

  return (
    <span className={`font-num inline-flex items-center gap-1 text-sm font-medium ${toneClass}`}>
      {isUp ? (
        <ArrowUpRight size={15} weight="regular" />
      ) : isDown ? (
        <ArrowDownRight size={15} weight="regular" />
      ) : (
        <Minus size={14} weight="regular" />
      )}
      {isUp ? '+' : isDown ? '-' : ''}
      {rounded}
      {unit} vs last mo
    </span>
  );
}

function compactInrTick(value: number): string {
  if (value >= 100000) return `\u20B9${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `\u20B9${(value / 1000).toFixed(0)}k`;
  return `\u20B9${value}`;
}

export function DashboardPage() {
  const { state, theme } = useWorkspace();
  const [source, setSource] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sourcesKey = state?.sources.join('|') ?? '';

  useEffect(() => {
    setSource('');
  }, [sourcesKey]);

  useEffect(() => {
    if (!state?.loaded) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchDashboard(source || undefined)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Failed to load dashboard data.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [state?.loaded, state?.row_count, state?.model.n_corrections, source]);

  if (!state?.loaded) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <EmptyWorkspace sectionTitle="Dashboard" />
      </div>
    );
  }

  const accentHex = theme === 'dark' ? '#60A5FA' : '#1D4ED8';
  const gridColor = theme === 'dark' ? '#1B2942' : '#E2E7EF';
  const tickColor = theme === 'dark' ? '#9BAAC2' : '#4A5568';
  const tooltipStyle = {
    backgroundColor: 'var(--chart-tooltip-bg)',
    borderColor: 'var(--border)',
    borderRadius: '0.375rem',
    color: 'var(--ink)',
    fontSize: '0.875rem',
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
            Dashboard
          </h1>
          <p className="font-num mt-1.5 text-sm text-[var(--ink-muted)]">
            {state.row_count.toLocaleString('en-IN')} transactions
            {state.date_bounds
              ? ` | ${formatDate(state.date_bounds.min)} to ${formatDate(state.date_bounds.max)}`
              : ''}
            {state.source_mode === 'sample' ? ' | Sample statement' : ''}
          </p>
        </div>

        {state.sources.length > 1 && (
          <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--ink-muted)]">
            <span>Source</span>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
            >
              <option value="">All accounts</option>
              {state.sources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {state.upload_summary && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md bg-[var(--subtle)] px-5 py-3 text-sm text-[var(--ink-muted)]">
          <span className="font-medium text-[var(--ink)]">Merged upload summary</span>
          <span className="font-num">
            {state.upload_summary.files.map(([name, rows]) => `${name} (${rows})`).join(', ')}
          </span>
          <span className="font-num">
            Duplicates removed:{' '}
            <strong className="font-semibold text-[var(--ink)]">
              {state.upload_summary.duplicates_removed}
            </strong>
          </span>
          <span className="font-num">
            Self transfers paired:{' '}
            <strong className="font-semibold text-[var(--ink)]">
              {state.upload_summary.self_transfers}
            </strong>
          </span>
        </div>
      )}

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
        <div className="grid grid-cols-2 gap-6 border-y border-[var(--border)] py-6 sm:grid-cols-3 lg:grid-cols-5 lg:gap-0 lg:divide-x lg:divide-[var(--border)]">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="space-y-3 lg:px-6 lg:first:pl-0 lg:last:pr-0">
              <div className="h-4 w-24 animate-pulse rounded-sm bg-[var(--subtle)]" />
              <div className="h-8 w-32 animate-pulse rounded-sm bg-[var(--subtle)]" />
              <div className="h-4 w-28 animate-pulse rounded-sm bg-[var(--subtle)]" />
            </div>
          ))}
        </div>
      ) : data ? (
        <>
          <section aria-label="Key metrics">
            <div className="grid grid-cols-2 gap-x-6 gap-y-6 border-y border-[var(--border)] py-6 sm:grid-cols-3 lg:grid-cols-5 lg:gap-0 lg:divide-x lg:divide-[var(--border)] lg:py-0">
              <div className="lg:py-6 lg:pr-6">
                <p className="text-sm text-[var(--ink-muted)]">Total spent</p>
                <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                  {formatInr(data.summary.spent)}
                </p>
                <div className="mt-2">
                  <DeltaReadout value={data.mom.spent} invert />
                </div>
              </div>

              <div className="lg:px-6 lg:py-6">
                <p className="text-sm text-[var(--ink-muted)]">Transfers out</p>
                <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                  {formatInr(data.summary.transfers)}
                </p>
                <div className="mt-2">
                  <DeltaReadout value={data.mom.transfers} invert />
                </div>
              </div>

              <div className="lg:px-6 lg:py-6">
                <p className="text-sm text-[var(--ink-muted)]">Income</p>
                <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                  {formatInr(data.summary.income)}
                </p>
                <div className="mt-2">
                  <DeltaReadout value={data.mom.income} />
                </div>
              </div>

              <div className="lg:px-6 lg:py-6">
                <p className="text-sm text-[var(--ink-muted)]">Savings</p>
                <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                  {formatInr(data.summary.savings)}
                </p>
                <div className="mt-2">
                  <DeltaReadout value={data.mom.savings} />
                </div>
              </div>

              <div className="lg:py-6 lg:pl-6">
                <p className="text-sm text-[var(--ink-muted)]">Savings rate</p>
                <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                  {formatPct(data.summary.savings_pct, 1)}
                </p>
                <div className="mt-2">
                  <DeltaReadout value={data.mom.savings_pct} unit=" pts" />
                </div>
              </div>
            </div>
            <p className="mt-3 max-w-[65ch] text-sm text-[var(--ink-muted)]">
              Spending equals debits except Transfers (shown separately). Credits such as salary
              and refunds count as income. Savings equals income minus spent.
              {data.has_self_transfers
                ? ' Self transfers between your own accounts count as neither.'
                : ''}
            </p>
          </section>

          {data.summary.spent === 0 ? (
            <div className="border-t border-[var(--border)] py-10 text-base text-[var(--ink-muted)]">
              No spending debit transactions in this selection, so there are no charts to display.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-6">
                  <div className="mb-5 flex items-baseline justify-between gap-2">
                    <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Spending by category
                    </h2>
                    <span className="font-num text-sm text-[var(--ink-muted)]">
                      {data.categories.length} categories
                    </span>
                  </div>

                  <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-12">
                    <div className="h-64 sm:col-span-5">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.categories}
                            dataKey="amount"
                            nameKey="category"
                            cx="50%"
                            cy="50%"
                            innerRadius={56}
                            outerRadius={88}
                            paddingAngle={2}
                            strokeWidth={0}
                            isAnimationActive={false}
                          >
                            {data.categories.map((entry) => (
                              <Cell
                                key={entry.category}
                                fill={getCategoryColor(entry.category, theme)}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={tooltipStyle}
                            formatter={(val: number, name: string) => {
                              const found = data.categories.find((c) => c.category === name);
                              return [
                                `${formatInr(val)} (${formatPct(found?.pct ?? 0, 1)})`,
                                name,
                              ];
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="sm:col-span-7">
                      <ul className="divide-y divide-[var(--border)] text-sm">
                        {data.categories.map((item) => (
                          <li
                            key={item.category}
                            className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: getCategoryColor(item.category, theme),
                                }}
                              />
                              <span className="truncate text-[var(--ink)]">{item.category}</span>
                            </span>
                            <span className="font-num shrink-0 text-right text-sm text-[var(--ink-muted)]">
                              <strong className="font-medium text-[var(--ink)]">
                                {formatInr(item.amount)}
                              </strong>{' '}
                              ({formatPct(item.pct, 0)})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>

                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-6">
                  <div className="mb-5 flex items-baseline justify-between gap-2">
                    <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Monthly spending
                    </h2>
                    <span className="font-num text-sm text-[var(--ink-muted)]">
                      {data.monthly.length} months
                    </span>
                  </div>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.monthly}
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
                          formatter={(val: number) => [formatInr(val), 'Spent']}
                        />
                        <Bar
                          dataKey="amount"
                          fill={accentHex}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={44}
                          animationDuration={300}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              <div className="grid grid-cols-1 gap-10 border-t border-[var(--border)] pt-10 lg:grid-cols-12">
                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-6">
                  <div className="mb-5 flex items-baseline justify-between gap-2">
                    <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Top 5 merchants
                    </h2>
                    <span className="text-sm text-[var(--ink-muted)]">By total spend</span>
                  </div>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.top_merchants}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid stroke={gridColor} strokeDasharray="3 3" horizontal={false} />
                        <XAxis
                          type="number"
                          tickFormatter={compactInrTick}
                          tick={{ fill: tickColor, fontSize: 13 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="merchant"
                          tick={{ fill: tickColor, fontSize: 13 }}
                          axisLine={false}
                          tickLine={false}
                          width={124}
                        />
                        <Tooltip
                          cursor={{ fill: 'var(--accent-soft)' }}
                          contentStyle={tooltipStyle}
                          formatter={(
                            val: number,
                            _name: string,
                            item: { payload?: { count?: number } },
                          ) => [`${formatInr(val)} (${item.payload?.count ?? 0} txns)`, 'Spent']}
                        />
                        <Bar
                          dataKey="amount"
                          fill={accentHex}
                          radius={[0, 4, 4, 0]}
                          maxBarSize={26}
                          animationDuration={300}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="lg:col-span-6">
                  <div className="mb-5 flex items-baseline justify-between gap-2">
                    <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Biggest 5 transactions
                    </h2>
                    <span className="text-sm text-[var(--ink-muted)]">Largest single debits</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-sm font-medium text-[var(--ink-muted)]">
                          <th className="pb-3 pr-4">Date</th>
                          <th className="pb-3 pr-4">Merchant</th>
                          <th className="pb-3 pr-4">Category</th>
                          <th className="pb-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {data.biggest_transactions.map((row, idx) => {
                          const meta = getCategoryMeta(row.category);
                          const IconComp = meta.icon;
                          return (
                            <tr key={`${row.date}-${row.merchant}-${idx}`}>
                              <td className="font-num whitespace-nowrap py-3.5 pr-4 text-sm text-[var(--ink-muted)]">
                                {formatDate(row.date)}
                              </td>
                              <td className="max-w-[180px] truncate py-3.5 pr-4 text-base font-medium text-[var(--ink)]">
                                {row.merchant}
                              </td>
                              <td className="whitespace-nowrap py-3.5 pr-4">
                                <span className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                                  <IconComp
                                    size={15}
                                    weight="regular"
                                    style={{ color: getCategoryColor(row.category, theme) }}
                                  />
                                  {row.category}
                                </span>
                              </td>
                              <td className="font-num whitespace-nowrap py-3.5 text-right text-base font-medium text-[var(--ink)]">
                                {formatInr(row.amount, 2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
