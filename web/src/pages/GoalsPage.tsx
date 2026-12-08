import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CaretDown,
  CaretUp,
  Check,
  Plus,
  Trash,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import { EmptyWorkspace } from '../components/EmptyWorkspace';
import {
  ApiError,
  createGoal,
  deleteGoal,
  fetchGoals,
  updateGoalSaved,
} from '../lib/api';
import { formatDate, formatInr, sanitizeDashes } from '../lib/format';
import { useWorkspace } from '../state/workspace';
import type { GoalItem, GoalsData } from '../types/api';

function defaultTargetDate(): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

function minTargetDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

function statusPillClasses(status: GoalItem['evaluation']['status']): string {
  if (status === 'On track') {
    return 'bg-[var(--positive-soft)] text-[var(--positive)] border-[var(--positive)]/30';
  }
  if (status === 'Slightly behind') {
    return 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/30';
  }
  return 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/30';
}

function progressBarColor(status: GoalItem['evaluation']['status']): string {
  if (status === 'On track') return 'bg-[var(--positive)]';
  if (status === 'Slightly behind') return 'bg-[var(--warning)]';
  return 'bg-[var(--danger)]';
}

export function GoalsPage() {
  const { state, pushToast } = useWorkspace();

  const [data, setData] = useState<GoalsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(true);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [targetDate, setTargetDate] = useState(defaultTargetDate);
  const [saved, setSaved] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [savedDrafts, setSavedDrafts] = useState<Record<string, string>>({});
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);

  const loadGoalsData = useCallback(async () => {
    if (!state?.loaded) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGoals();
      setData(res);
      setFormOpen(res.goals.length === 0);
      const drafts: Record<string, string> = {};
      for (const goal of res.goals) {
        drafts[goal.id] = String(Math.round(goal.saved));
      }
      setSavedDrafts(drafts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load goals.');
    } finally {
      setLoading(false);
    }
  }, [state?.loaded]);

  useEffect(() => {
    if (state?.loaded) {
      void loadGoalsData();
    }
  }, [state?.loaded, state?.row_count, state?.model.n_corrections, loadGoalsData]);

  if (!state?.loaded) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <EmptyWorkspace sectionTitle="Goals" />
      </div>
    );
  }

  const handleCreateGoal = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsedTarget = Number(target);
    const parsedSaved = saved.trim() === '' ? 0 : Number(saved);

    if (!name.trim()) {
      setFormError('Give the goal a name.');
      return;
    }
    if (Number.isNaN(parsedTarget) || parsedTarget <= 0) {
      setFormError('The target amount must be more than 0.');
      return;
    }
    if (Number.isNaN(parsedSaved) || parsedSaved < 0) {
      setFormError('The amount already saved cannot be negative.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await createGoal({
        name: name.trim(),
        target: parsedTarget,
        target_date: targetDate,
        saved: parsedSaved,
      });
      setData(updated);
      setName('');
      setTarget('');
      setSaved('0');
      setTargetDate(defaultTargetDate());
      setFormOpen(false);
      const drafts: Record<string, string> = {};
      for (const goal of updated.goals) {
        drafts[goal.id] = String(Math.round(goal.saved));
      }
      setSavedDrafts(drafts);
      pushToast('Savings goal added.', 'success');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create goal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateSaved = async (goalId: string) => {
    const raw = savedDrafts[goalId] ?? '0';
    const num = Number(raw);
    if (Number.isNaN(num) || num < 0) {
      pushToast('Saved amount cannot be negative.', 'error');
      return;
    }
    setBusyGoalId(goalId);
    try {
      const updated = await updateGoalSaved(goalId, num);
      setData(updated);
      pushToast('Updated saved amount.', 'success');
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Could not update goal.', 'error');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleDeleteGoal = async (goalId: string, goalName: string) => {
    setBusyGoalId(goalId);
    try {
      const updated = await deleteGoal(goalId);
      setData(updated);
      if (updated.goals.length === 0) setFormOpen(true);
      pushToast(`Deleted goal "${goalName}".`, 'info');
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Could not delete goal.', 'error');
    } finally {
      setBusyGoalId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
            Savings goals
          </h1>
          <p className="mt-1.5 text-base text-[var(--ink-muted)]">
            Track targets against your recent average monthly savings and see discretionary cut
            suggestions when behind pace.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFormOpen((prev) => !prev)}
          className="inline-flex h-10 items-center gap-2 self-start whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--subtle)] sm:self-auto"
        >
          <Plus size={16} weight="regular" />
          Add a goal
          {formOpen ? (
            <CaretUp size={14} weight="regular" />
          ) : (
            <CaretDown size={14} weight="regular" />
          )}
        </button>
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

      {data && (
        <section aria-label="Savings summary" className="space-y-4">
          <div className="grid grid-cols-1 gap-y-6 border-y border-[var(--border)] py-6 sm:grid-cols-3 sm:gap-y-0 sm:divide-x sm:divide-[var(--border)] sm:py-0">
            <div className="sm:py-6 sm:pr-6">
              <p className="text-sm text-[var(--ink-muted)]">Average monthly savings</p>
              <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                {formatInr(data.recent_savings.savings)}
              </p>
            </div>
            <div className="sm:px-6 sm:py-6">
              <p className="text-sm text-[var(--ink-muted)]">Statement period</p>
              <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                {sanitizeDashes(data.recent_savings.period_label || 'No months available')}
              </p>
            </div>
            <div className="sm:py-6 sm:pl-6">
              <p className="text-sm text-[var(--ink-muted)]">Active goals</p>
              <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                {data.goals.length}
              </p>
            </div>
          </div>

          <p className="max-w-[65ch] text-sm text-[var(--ink-muted)]">
            Savings equals income minus spending across all accounts (Transfers are not subtracted).
            Averaged over {data.recent_savings.months.length} month(s). Partial final months are
            excluded.
          </p>

          {data.combined_warning && (
            <div className="flex items-start gap-2.5 rounded-md border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-4 py-3.5 text-sm text-[var(--ink)]">
              <Warning
                size={18}
                weight="regular"
                className="mt-0.5 shrink-0 text-[var(--warning)]"
              />
              <div>
                <p className="font-medium">{sanitizeDashes(data.combined_warning)}</p>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  Each goal below is evaluated independently as if all your monthly savings went to
                  it.
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {formOpen && (
        <section className="rounded-md bg-[var(--subtle)] p-6">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Add a savings goal
          </h2>
          <form onSubmit={(e) => void handleCreateGoal(e)} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1.5">
                <span className="block text-sm font-medium text-[var(--ink-muted)]">Goal name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Emergency fund"
                  className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)]"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-medium text-[var(--ink-muted)]">
                  Target amount (₹)
                </span>
                <input
                  type="number"
                  min={1}
                  step={1000}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="60000"
                  className="font-num h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)]"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-medium text-[var(--ink-muted)]">
                  Target date
                </span>
                <input
                  type="date"
                  value={targetDate}
                  min={minTargetDate()}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="font-num h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] transition-colors focus:border-[var(--accent)]"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-medium text-[var(--ink-muted)]">
                  Already saved (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={saved}
                  onChange={(e) => setSaved(e.target.value)}
                  className="font-num h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] transition-colors focus:border-[var(--accent)]"
                />
              </label>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--ink)]"
              >
                <WarningCircle size={16} weight="regular" className="shrink-0 text-[var(--danger)]" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Plus size={16} weight="regular" />
                {submitting ? 'Adding goal...' : 'Add goal'}
              </button>
            </div>
          </form>
        </section>
      )}

      {loading && !data ? (
        <div className="space-y-6 border-t border-[var(--border)] pt-8">
          <div className="h-40 animate-pulse rounded-md bg-[var(--subtle)]" />
        </div>
      ) : data && data.goals.length === 0 ? (
        <div className="border-t border-[var(--border)] py-10 text-base text-[var(--ink-muted)]">
          No savings goals yet. Add one above to see whether your current monthly savings rate keeps
          you on track.
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {data?.goals.map((goal) => {
            const ev = goal.evaluation;
            const pct = Math.min(Math.max(ev.progress * 100, 0), 100);
            const busy = busyGoalId === goal.id;

            return (
              <article key={goal.id} className="py-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {goal.name}
                    </h3>
                    <p className="font-num mt-1 text-sm text-[var(--ink-muted)]">
                      {formatInr(goal.saved)} of {formatInr(goal.target)} ({Math.round(pct)}%)
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 rounded-full border px-3 py-0.5 text-sm font-medium ${statusPillClasses(ev.status)}`}
                  >
                    {ev.status}
                  </span>
                </div>

                <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--subtle)]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${progressBarColor(ev.status)}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
                  <div>
                    <dt className="text-sm text-[var(--ink-muted)]">Target date</dt>
                    <dd className="font-num mt-1 text-base font-semibold text-[var(--ink)]">
                      {formatDate(goal.target_date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-[var(--ink-muted)]">Months left</dt>
                    <dd className="font-num mt-1 text-base font-semibold text-[var(--ink)]">
                      {ev.months_left}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-[var(--ink-muted)]">Needed per month</dt>
                    <dd className="font-num mt-1 text-base font-semibold text-[var(--ink)]">
                      {formatInr(ev.needed)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-[var(--ink-muted)]">You save per month</dt>
                    <dd className="font-num mt-1 text-base font-semibold text-[var(--ink)]">
                      {formatInr(ev.savings)}
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-sm text-[var(--ink-muted)]">Projected reach date</dt>
                    <dd className="font-num mt-1 text-base font-semibold text-[var(--ink)]">
                      {sanitizeDashes(ev.reach_date_label)}
                    </dd>
                  </div>
                </dl>

                {ev.date_passed && (
                  <div className="mt-5 flex items-start gap-2.5 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3.5 text-sm text-[var(--ink)]">
                    <WarningCircle
                      size={18}
                      weight="regular"
                      className="mt-0.5 shrink-0 text-[var(--danger)]"
                    />
                    <span>
                      The target date has passed with {formatInr(ev.remaining)} remaining. Delete
                      this goal and recreate it with a new date.
                    </span>
                  </div>
                )}

                {!ev.date_passed && ev.status === 'Off track' && (
                  <div className="mt-6 space-y-2.5 border-l-2 border-[var(--accent)] pl-4">
                    <p className="text-sm font-semibold text-[var(--ink)]">
                      To close the gap of {formatInr(ev.gap)}/month:
                    </p>
                    {goal.cuts.length > 0 && (
                      <ul className="space-y-1.5 text-base text-[var(--ink-muted)]">
                        {goal.cuts.map((cut) => (
                          <li key={cut.category} className="font-num flex items-start gap-2.5">
                            <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                            <span>{sanitizeDashes(cut.text)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {goal.uncovered >= 1 && (
                      <p className="flex items-start gap-2 pt-1 text-sm text-[var(--warning)]">
                        <Warning size={16} weight="regular" className="mt-0.5 shrink-0" />
                        <span>
                          Cuts up to 50% in Food, Shopping, Entertainment, and Travel still leave{' '}
                          {formatInr(goal.uncovered)}/month uncovered. Try a later date or smaller
                          target.
                        </span>
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
                  <div className="flex flex-wrap items-end gap-2.5">
                    <label className="space-y-1">
                      <span className="block text-sm font-medium text-[var(--ink-muted)]">
                        Update saved (₹)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={savedDrafts[goal.id] ?? String(Math.round(goal.saved))}
                        onChange={(e) =>
                          setSavedDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))
                        }
                        className="font-num h-10 w-36 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] transition-colors focus:border-[var(--accent)]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateSaved(goal.id)}
                      className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--subtle)] disabled:opacity-50"
                    >
                      <Check size={15} weight="regular" />
                      Save
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteGoal(goal.id, goal.name)}
                    className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--danger)] disabled:opacity-50"
                  >
                    <Trash size={15} weight="regular" />
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
