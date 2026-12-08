import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from '@phosphor-icons/react';
import { Z_INDEX } from '../lib/zIndex';
import { useWorkspace } from '../state/workspace';
import { StatementUploader } from './StatementUploader';

export function UploadModal() {
  const { uploadModalOpen, closeUploadModal } = useWorkspace();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!uploadModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeUploadModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uploadModalOpen, closeUploadModal]);

  return (
    <AnimatePresence>
      {uploadModalOpen && (
        <div
          style={{ zIndex: Z_INDEX.modal }}
          className="fixed inset-0 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            onClick={closeUploadModal}
            className="fixed inset-0 bg-[#050A14]/55 backdrop-blur-xs"
          />

          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 8 }}
            transition={{
              duration: reducedMotion ? 0 : 0.18,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-10 w-full max-w-xl rounded-sm border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl sm:p-7"
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="upload-modal-title"
                  className="text-2xl font-semibold tracking-[-0.025em] text-[var(--ink)]"
                >
                  Upload bank or UPI statement
                </h2>
                <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
                  UPI IDs and long account numbers are masked while parsing.
                </p>
              </div>
              <button
                type="button"
                onClick={closeUploadModal}
                aria-label="Close upload dialog"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] transition-colors duration-200 hover:bg-[var(--subtle)] hover:text-[var(--ink)]"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            <StatementUploader onSuccess={closeUploadModal} showSampleButton compact />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
