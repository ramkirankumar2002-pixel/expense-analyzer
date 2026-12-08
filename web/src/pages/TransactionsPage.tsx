import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowCounterClockwise,
  Check,
  MagnifyingGlass,
  WarningCircle,
} from '@phosphor-icons/react';
import { EmptyWorkspace } from '../components/EmptyWorkspace';
import { ApiError, fetchTransactions, saveCorrections } from '../lib/api';
import { getCategoryColor, getCategoryMeta } from '../lib/categories';
import { formatDate, formatInr } from '../lib/format';
import { Z_INDEX } from '../lib/zIndex';
import { useWorkspace } from '../state/workspace';
import type { TransactionsData } from '../types/api';

type FlowFilter = 'all' | 'debit' | 'credit';

export function TransactionsPage() {
  const { state, theme, handleStateUpdated, pushToast } = useWorkspace();
  const reducedMotion = useReducedMotion();

  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState('');

  const [data, setData] = useState<TransactionsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEdits, setPendingEdits] = useState<Map<number, string>>(new Map());
  const [saving, setSaving] = useState(false);

  const dateMin = state?.date_bounds?.min ?? '';
  const dateMax = state?.date_bounds?.max ?? '';
  const sourcesKey = state?.sources.join('|') ?? '';

  useEffect(() => {
    setStart(dateMin);
    setEnd(dateMax);
    setSource('');
    setFlowFilter('all');
    setSelectedCategory('');
    setMinAmount('');
    setMaxAmount('');
    setSearch('');
    setPendingEdits(new Map());
  }, [dateMin, dateMax, sourcesKey]);

  const effectiveCategories = useMemo(() => {
    if (!state) return undefined;
    if (selectedCategory) return [selectedCategory];
    if (flowFilter === 'debit') return state.categories;
    if (flowFilter === 'credit') return state.credit_labels;
    return undefined;
  }, [state, selectedCategory, flowFilter]);

  const loadRows = useCallback(async () => {
    if (!state?.loaded) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchTransactions({
        source: source || undefined,
        search,
        start: start || undefined,
        end: end || undefined,
        categories:
          effectiveCategories && effectiveCategories.length > 0
            ? effectiveCategories
            : undefined,
        min_amount: minAmount.trim() !== '' ? Number(minAmount) : null,
        max_amount: maxAmount.trim() !== '' ? Number(maxAmount) : null,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load transactions.');
    } finally {
      setLoading(false);
    }
  }, [state?.loaded, source, search, start, end, effectiveCategories, minAmount, maxAmount]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRows();
    }, 140);
    return () => window.clearTimeout(timer);
  }, [loadRows]);

  if (!state?.loaded) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <EmptyWorkspace sectionTitle="Transactions" />
      </div>
    );
  }

  const handleFlowChange = (nextFlow: FlowFilter) => {
    setFlowFilter(nextFlow);
    if (!selectedCategory) return;
    if (nextFlow === 'debit' && !state.categories.includes(selectedCategory)) {
      setSelectedCategory('');
    } else if (nextFlow === 'credit' && !state.credit_labels.includes(selectedCategory)) {
      setSelectedCategory('');
    }
  };

  const handleCategorySelect = (nextCat: string) => {
    setSelectedCategory(nextCat);
    if (!nextCat) return;
    if (state.categories.includes(nextCat)) {
      setFlowFilter('debit');
    } else if (state.credit_labels.includes(nextCat)) {
      setFlowFilter('credit');
    } else {
      setFlowFilter('all');
    }
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    source !== '' ||
    start !== dateMin ||
    end !== dateMax ||
    minAmount.trim() !== '' ||
    maxAmount.trim() !== '' ||
    selectedCategory !== '' ||
    flowFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setSource('');
    setStart(dateMin);
    setEnd(dateMax);
    setMinAmount('');
    setMaxAmount('');
    setFlowFilter('all');
    setSelectedCategory('');
  };

  const handleCategoryChange = (rowId: number, originalCategory: string, nextCategory: string) => {
    setPendingEdits((prev) => {
      const next = new Map(prev);
      if (nextCategory === originalCategory) {
        next.delete(rowId);
      } else {
        next.set(rowId, nextCategory);
      }
      return next;
    });
  };

  const handleSaveCorrections = async () => {
    if (pendingEdits.size === 0) return;
    setSaving(true);
    try {
      const updates = Array.from(pendingEdits.entries()).map(([id, category]) => ({
        id,
        category,
      }));
      const res = await saveCorrections(updates);
      handleStateUpdated(res.state, false);
      setPendingEdits(new Map());
      await loadRows();
      pushToast(`Saved ${res.saved} category correction(s). Matching merchants updated.`, 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not save corrections.';
      pushToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const hasMultipleSources = state.sources.length > 1;

  const readOnlyCategoryTone = (category: string) => {
    if (category === 'Income') return 'text-[var(--positive)]';
    if (category === 'Refund') return 'text-[var(--accent)]';
    return 'text-[var(--ink-muted)]';
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 pt-8 pb-24 sm:px-6 sm:pt-10 lg:px-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
            Transactions
          </h1>
          <p className="mt-1.5 text-base text-[var(--ink-muted)]">
            Filter the ledger or fix any debit category inline. Credits and self transfers are
            read-only.
          </p>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 self-start whitespace-nowrap py-1 text-sm font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] sm:self-auto"
          >
            <ArrowCounterClockwise size={15} weight="regular" />
            Reset filters
          </button>
        )}
      </header>

      <section aria-label="Transaction filters" className="space-y-3 rounded-md bg-[var(--subtle)] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <MagnifyingGlass
              size={16}
              weight="regular"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ink-muted)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant or narration"
              aria-label="Search merchant or narration"
              className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] pr-3 pl-9 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)]"
            />
          </div>

          <div
            role="group"
            aria-label="Filter by transaction flow"
            className="inline-flex h-10 shrink-0 items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5"
          >
            {(
              [
                ['all', 'All'],
                ['debit', 'Debits'],
                ['credit', 'Credits'],
              ] as const
            ).map(([key, label]) => {
              const active = flowFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleFlowChange(key)}
                  aria-pressed={active}
                  className={`h-full rounded-sm px-3.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => handleCategorySelect(e.target.value)}
            aria-label="Filter by category"
            className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] lg:w-52"
          >
            <option value="">All categories</option>
            <optgroup label="Spending & transfers">
              {state.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </optgroup>
            {state.credit_labels.length > 0 && (
              <optgroup label="Credits">
                {state.credit_labels.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </optgroup>
            )}
            {state.has_self_transfers && (
              <optgroup label="Internal">
                <option value={state.self_transfer_label}>{state.self_transfer_label}</option>
              </optgroup>
            )}
          </select>

          {hasMultipleSources && (
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              aria-label="Filter by account source"
              className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] lg:w-44"
            >
              <option value="">All accounts</option>
              {state.sources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="date"
            value={start}
            min={dateMin}
            max={dateMax}
            onChange={(e) => setStart(e.target.value)}
            aria-label="Start date"
            className="font-num h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
          />
          <input
            type="date"
            value={end}
            min={dateMin}
            max={dateMax}
            onChange={(e) => setEnd(e.target.value)}
            aria-label="End date"
            className="font-num h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
          />
          <input
            type="number"
            min={0}
            step={100}
            value={minAmount}
            onChange={(e) => setMinAmount(e.target.value)}
            placeholder="Min ₹"
            aria-label="Minimum amount in rupees"
            className="font-num h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)]"
          />
          <input
            type="number"
            min={0}
            step={100}
            value={maxAmount}
            onChange={(e) => setMaxAmount(e.target.value)}
            placeholder={`Max ₹${Math.round(state.amount_max)}`}
            aria-label="Maximum amount in rupees"
            className="font-num h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)]"
          />
        </div>
      </section>

      {data && (
        <div className="grid grid-cols-2 gap-6 border-b border-[var(--border)] pb-5 sm:grid-cols-4">
          <div>
            <p className="text-sm text-[var(--ink-muted)]">Showing</p>
            <p className="font-display font-num mt-1 text-xl font-semibold text-[var(--ink)]">
              {data.filtered_count.toLocaleString('en-IN')} of{' '}
              {data.total_count.toLocaleString('en-IN')}
            </p>
          </div>
          <div>
            <p className="text-sm text-[var(--ink-muted)]">Spent</p>
            <p className="font-display font-num mt-1 text-xl font-semibold text-[var(--ink)]">
              {formatInr(data.totals.spent)}
            </p>
          </div>
          <div>
            <p className="text-sm text-[var(--ink-muted)]">Transfers out</p>
            <p className="font-display font-num mt-1 text-xl font-semibold text-[var(--ink)]">
              {formatInr(data.totals.transfers)}
            </p>
          </div>
          <div>
            <p className="text-sm text-[var(--ink-muted)]">Income</p>
            <p className="font-display font-num mt-1 text-xl font-semibold text-[var(--ink)]">
              {formatInr(data.totals.income)}
            </p>
          </div>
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

      <section aria-label="Transaction ledger">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--border)] text-sm font-medium text-[var(--ink-muted)]">
                <th className="py-3 pr-4">Date</th>
                <th className="px-4 py-3">Merchant & narration</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Category</th>
                {hasMultipleSources && <th className="py-3 pl-4">Source</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading && !data ? (
                <tr>
                  <td
                    colSpan={hasMultipleSources ? 6 : 5}
                    className="py-12 text-center text-base text-[var(--ink-muted)]"
                  >
                    Loading transactions...
                  </td>
                </tr>
              ) : data && data.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={hasMultipleSources ? 6 : 5}
                    className="py-12 text-center text-base text-[var(--ink-muted)]"
                  >
                    No transactions match the current filters.
                  </td>
                </tr>
              ) : (
                data?.rows.map((row) => {
                  const editedCategory = pendingEdits.get(row.id);
                  const currentCategory = editedCategory ?? row.category;
                  const isDirty = editedCategory !== undefined;
                  const meta = getCategoryMeta(currentCategory);
                  const IconComp = meta.icon;

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors hover:bg-[var(--subtle)]/50 ${
                        isDirty ? 'bg-[var(--accent-soft)] shadow-[inset_3px_0_0_var(--accent)]' : ''
                      }`}
                    >
                      <td className="font-num whitespace-nowrap py-4 pr-4 pl-2 text-sm text-[var(--ink-muted)]">
                        {formatDate(row.date)}
                      </td>
                      <td className="max-w-sm px-4 py-4">
                        <p className="truncate text-base font-medium text-[var(--ink)]">
                          {row.merchant}
                        </p>
                        <p
                          title={row.description}
                          className="mt-0.5 truncate text-sm text-[var(--ink-muted)]"
                        >
                          {row.description}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-sm">
                        <span
                          className={
                            row.type === 'credit'
                              ? 'font-medium text-[var(--positive)]'
                              : 'text-[var(--ink-muted)]'
                          }
                        >
                          {row.type === 'credit' ? 'Credit' : 'Debit'}
                        </span>
                      </td>
                      <td
                        className={`font-num whitespace-nowrap px-4 py-4 text-right text-base font-medium ${
                          row.type === 'credit' ? 'text-[var(--positive)]' : 'text-[var(--ink)]'
                        }`}
                      >
                        {row.type === 'credit' ? '+' : ''}
                        {formatInr(row.amount, 2)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4">
                        {row.editable ? (
                          <div className="inline-flex items-center gap-2">
                            <IconComp
                              size={16}
                              weight="regular"
                              style={{ color: getCategoryColor(currentCategory, theme) }}
                            />
                            <select
                              value={currentCategory}
                              onChange={(e) =>
                                handleCategoryChange(row.id, row.category, e.target.value)
                              }
                              aria-label={`Category for ${row.merchant} on ${row.date}`}
                              className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
                            >
                              {state.categories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 text-sm font-medium ${readOnlyCategoryTone(row.category)}`}
                          >
                            <IconComp
                              size={15}
                              weight="regular"
                              style={{ color: getCategoryColor(row.category, theme) }}
                            />
                            {row.category}
                          </span>
                        )}
                      </td>
                      {hasMultipleSources && (
                        <td className="whitespace-nowrap py-4 pl-4 text-sm text-[var(--ink-muted)]">
                          {row.source}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AnimatePresence>
        {pendingEdits.size > 0 && (
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            style={{ zIndex: Z_INDEX.stickyNav }}
            className="fixed inset-x-4 bottom-4 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--accent)]/40 bg-[var(--surface)] px-5 py-3.5 shadow-xl"
          >
            <div className="text-base text-[var(--ink)]">
              <span className="font-num font-semibold text-[var(--accent)]">
                {pendingEdits.size}
              </span>{' '}
              unsaved {pendingEdits.size === 1 ? 'change' : 'changes'}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setPendingEdits(new Map())}
                className="h-9 rounded-md px-3 text-sm font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveCorrections()}
                className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Check size={16} weight="regular" />
                {saving ? 'Saving...' : 'Save corrections'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
