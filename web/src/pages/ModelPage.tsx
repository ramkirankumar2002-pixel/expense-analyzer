import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowsClockwise,
  ArrowUpRight,
  Info,
  WarningCircle,
} from '@phosphor-icons/react';
import { ApiError, retrainModel } from '../lib/api';
import { formatPct } from '../lib/format';
import { useWorkspace } from '../state/workspace';

function RetrainDelta({ deltaPts }: { deltaPts: number | null }) {
  if (deltaPts === null) return null;
  const isUp = deltaPts > 0.05;
  const isDown = deltaPts < -0.05;
  const tone = isUp
    ? 'text-[var(--positive)]'
    : isDown
      ? 'text-[var(--danger)]'
      : 'text-[var(--ink-muted)]';

  return (
    <span className={`font-num mt-2 inline-flex items-center gap-1 text-sm font-medium ${tone}`}>
      {isUp ? (
        <ArrowUpRight size={15} weight="regular" />
      ) : isDown ? (
        <ArrowDownRight size={15} weight="regular" />
      ) : null}
      {isUp ? '+' : isDown ? '-' : ''}
      {Math.abs(deltaPts).toFixed(1)} pts since retrain
    </span>
  );
}

export function ModelPage() {
  const { state, refreshState, pushToast } = useWorkspace();
  const [retraining, setRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matrixVersion, setMatrixVersion] = useState(0);
  const [matrixError, setMatrixError] = useState(false);

  const model = state?.model;

  const handleRetrain = async () => {
    setRetraining(true);
    setError(null);
    try {
      await retrainModel();
      await refreshState();
      setMatrixVersion((v) => v + 1);
      setMatrixError(false);
      pushToast('Model retrained with your saved corrections.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Model retraining failed.');
    } finally {
      setRetraining(false);
    }
  };

  if (!model) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="h-48 animate-pulse rounded-md bg-[var(--subtle)]" />
      </div>
    );
  }

  const retrainResult = model.retrain_result;
  const hybridDelta = retrainResult
    ? (retrainResult.after.hybrid - retrainResult.before.hybrid) * 100
    : null;
  const mlDelta = retrainResult
    ? (retrainResult.after.ml_only - retrainResult.before.ml_only) * 100
    : null;

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
            Model
          </h1>
          <p className="mt-1.5 text-base text-[var(--ink-muted)]">
            Hybrid rules and TF-IDF classifier evaluated on 436 messy Indian UPI rows.
          </p>
        </div>

        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <button
            type="button"
            disabled={retraining || model.n_corrections === 0}
            onClick={() => void handleRetrain()}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowsClockwise
              size={16}
              weight="regular"
              className={retraining ? 'animate-spin' : ''}
            />
            {retraining ? 'Retraining model...' : 'Retrain model'}
          </button>
          {model.n_corrections === 0 && (
            <span className="text-sm text-[var(--ink-muted)]">
              Save at least one correction on the Transactions page first.
            </span>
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

      <section aria-label="Model accuracy and configuration">
        <div
          className={`grid grid-cols-2 gap-x-6 gap-y-6 border-t border-[var(--border)] pt-6 lg:gap-0 lg:divide-x lg:divide-[var(--border)] lg:pt-0 ${
            retrainResult ? 'sm:grid-cols-3 lg:grid-cols-5' : 'lg:grid-cols-4'
          }`}
        >
          <div className="lg:py-6 lg:pr-6">
            <p className="text-sm text-[var(--ink-muted)]">Active classifier</p>
            <p className="font-display mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
              {model.name}
            </p>
          </div>

          <div className="lg:px-6 lg:py-6">
            <p className="text-sm text-[var(--ink-muted)]">Saved corrections</p>
            <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
              {model.n_corrections}
            </p>
          </div>

          <div className="lg:px-6 lg:py-6">
            <p className="text-sm text-[var(--ink-muted)]">Hybrid accuracy</p>
            <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--accent)] sm:text-[1.75rem]">
              {formatPct(model.scores.hybrid * 100, 1)}
            </p>
            <RetrainDelta deltaPts={hybridDelta} />
          </div>

          <div className={retrainResult ? 'lg:px-6 lg:py-6' : 'lg:py-6 lg:pl-6'}>
            <p className="text-sm text-[var(--ink-muted)]">ML-only accuracy</p>
            <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
              {formatPct(model.scores.ml_only * 100, 1)}
            </p>
            <RetrainDelta deltaPts={mlDelta} />
          </div>

          {retrainResult && (
            <div className="col-span-2 sm:col-span-1 lg:py-6 lg:pl-6">
              <p className="text-sm text-[var(--ink-muted)]">Held-out split</p>
              <p className="font-display font-num mt-2 text-2xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                {formatPct(retrainResult.clean_accuracy * 100, 1)}
              </p>
              <p className="font-num mt-2 text-sm text-[var(--ink-muted)]">
                Retrained with {retrainResult.n_corrections} correction(s)
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="border-t border-[var(--border)] pt-10">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Confusion matrix
          </h2>
          <p className="mt-1 max-w-[65ch] text-sm text-[var(--ink-muted)]">
            Fixed benchmark of unseen typos, UPI formats, and merchant names so before and after
            scores stay directly comparable.
          </p>
        </div>

        {matrixError ? (
          <div className="mt-6 flex items-center gap-2.5 rounded-md bg-[var(--subtle)] px-5 py-4 text-base text-[var(--ink-muted)]">
            <Info size={18} weight="regular" className="shrink-0 text-[var(--accent)]" />
            <span>
              Confusion matrix image has not been generated yet. Run categorizer.py or retrain to
              create it.
            </span>
          </div>
        ) : (
          <div className="mt-6 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)] p-6">
            <img
              src={`/api/model/confusion-matrix?v=${matrixVersion}`}
              alt="Confusion matrix on messy test set"
              onError={() => setMatrixError(true)}
              className="mx-auto max-h-[560px] w-auto max-w-full object-contain dark:invert-[0.92] dark:hue-rotate-180"
            />
          </div>
        )}
      </section>
    </div>
  );
}
