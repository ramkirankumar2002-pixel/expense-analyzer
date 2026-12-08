import { Play } from '@phosphor-icons/react';
import { useWorkspace } from '../state/workspace';

interface EmptyWorkspaceProps {
  sectionTitle: string;
}

export function EmptyWorkspace({ sectionTitle }: EmptyWorkspaceProps) {
  const { handleLoadSample, loadingSample, openUploadModal } = useWorkspace();

  return (
    <div className="mx-auto max-w-3xl px-4 py-20 sm:px-6 lg:px-8">
      <div className="border-t border-[var(--border)] pt-10">
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--ink)] sm:text-3xl">
          Load a statement to open {sectionTitle}
        </h1>
        <p className="mt-3 max-w-[54ch] text-base leading-relaxed text-[var(--ink-muted)]">
          Upload one or more CSV or Excel statements from your bank or UPI app, or load the built-in
          sample ledger to explore every chart and forecast immediately.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-6">
          <button
            type="button"
            disabled={loadingSample}
            onClick={() => void handleLoadSample()}
            className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-5 text-base font-medium text-[var(--accent-ink)] transition-colors duration-200 hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Play size={16} weight="regular" />
            <span>{loadingSample ? 'Loading sample...' : 'Try sample statement'}</span>
          </button>
          <button
            type="button"
            onClick={openUploadModal}
            className="text-base font-medium text-[var(--ink-muted)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors duration-200 hover:text-[var(--ink)] hover:decoration-[var(--ink)]"
          >
            or upload CSV / Excel
          </button>
        </div>
      </div>
    </div>
  );
}
