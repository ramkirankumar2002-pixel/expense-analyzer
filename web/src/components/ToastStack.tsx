import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle, Info, Warning, WarningCircle, X } from '@phosphor-icons/react';
import { Z_INDEX } from '../lib/zIndex';
import { useWorkspace, type ToastTone } from '../state/workspace';

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') {
    return <CheckCircle size={18} weight="regular" className="shrink-0 text-[var(--positive)]" />;
  }
  if (tone === 'warning') {
    return <Warning size={18} weight="regular" className="shrink-0 text-[var(--warning)]" />;
  }
  if (tone === 'error') {
    return <WarningCircle size={18} weight="regular" className="shrink-0 text-[var(--danger)]" />;
  }
  return <Info size={18} weight="regular" className="shrink-0 text-[var(--accent)]" />;
}

function toneBorderClass(tone: ToastTone): string {
  if (tone === 'success') return 'border-l-[var(--positive)]';
  if (tone === 'warning') return 'border-l-[var(--warning)]';
  if (tone === 'error') return 'border-l-[var(--danger)]';
  return 'border-l-[var(--accent)]';
}

export function ToastStack() {
  const { toasts, dismissToast } = useWorkspace();
  const reducedMotion = useReducedMotion();

  return (
    <div
      style={{ zIndex: Z_INDEX.toast }}
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 flex w-full max-w-sm flex-col gap-2"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{
              duration: reducedMotion ? 0 : 0.18,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-sm border border-[var(--border)] border-l-2 bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--ink)] shadow-lg ${toneBorderClass(
              toast.tone,
            )}`}
          >
            <ToastIcon tone={toast.tone} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-md p-0.5 text-[var(--ink-muted)] transition-colors duration-200 hover:text-[var(--ink)]"
            >
              <X size={15} weight="regular" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
