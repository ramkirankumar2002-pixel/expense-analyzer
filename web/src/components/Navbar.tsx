import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { List, Moon, Sun, UploadSimple, X } from '@phosphor-icons/react';
import { Z_INDEX } from '../lib/zIndex';
import { useWorkspace } from '../state/workspace';
import type { PageId } from '../types/api';

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'landing', label: 'Overview' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'insights', label: 'Insights' },
  { id: 'goals', label: 'Goals' },
  { id: 'model', label: 'Model' },
];

export function Navbar() {
  const { page, navigate, theme, toggleTheme, state, openUploadModal } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setScrolled(!entry.isIntersecting);
        }
      },
      { threshold: 0 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  const handleSelect = (id: PageId) => {
    navigate(id);
    setMobileOpen(false);
  };

  const showSurface = scrolled || mobileOpen;

  return (
    <>
      <div
        ref={sentinelRef}
        aria-hidden="true"
        className="pointer-events-none h-px w-full"
      />

      <header
        style={{ zIndex: Z_INDEX.stickyNav }}
        className={`sticky top-0 -mt-px h-[72px] border-b transition-colors duration-200 ${
          showSurface
            ? 'border-[var(--border)] bg-[var(--ground)]/92 backdrop-blur-md'
            : 'border-transparent bg-transparent'
        }`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-4 sm:gap-6 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => handleSelect('landing')}
            className="font-display shrink-0 whitespace-nowrap py-1 text-left text-[18px] font-semibold tracking-[-0.03em] text-[var(--ink)] transition-opacity duration-200 hover:opacity-80 sm:text-[21px]"
          >
            Expense Analyzer
          </button>

          <nav aria-label="Primary" className="hidden items-center gap-7 lg:flex">
            {NAV_ITEMS.map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleSelect(item.id)}
                  className={`relative whitespace-nowrap py-2 text-sm font-medium transition-colors duration-200 ${
                    active
                      ? 'text-[var(--ink)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <motion.span
                      layoutId={reducedMotion ? undefined : 'nav-underline'}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                      }
                      className="absolute inset-x-0 -bottom-px h-[2px] bg-[var(--accent)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {state?.loaded && (
              <span className="font-num hidden whitespace-nowrap text-sm text-[var(--ink-muted)] sm:inline">
                {state.row_count.toLocaleString('en-IN')} rows
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--ink-muted)] transition-colors duration-200 hover:bg-[var(--subtle)] hover:text-[var(--ink)]"
            >
              {theme === 'dark' ? (
                <Sun size={18} weight="regular" />
              ) : (
                <Moon size={18} weight="regular" />
              )}
            </button>

            <button
              type="button"
              onClick={openUploadModal}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--ink)] px-2.5 text-sm font-medium text-[var(--ground)] transition-opacity duration-200 hover:opacity-90 sm:gap-2 sm:px-3.5"
            >
              <UploadSimple size={15} weight="regular" />
              <span>Upload</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] text-[var(--ink)] transition-colors duration-200 hover:bg-[var(--subtle)] lg:hidden"
            >
              {mobileOpen ? <X size={18} weight="regular" /> : <List size={18} weight="regular" />}
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.16 }}
              style={{ zIndex: Z_INDEX.drawerBackdrop }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 top-[72px] bg-[#050A14]/45 backdrop-blur-xs lg:hidden"
            />
            <motion.div
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ zIndex: Z_INDEX.drawerBackdrop + 1 }}
              className="fixed inset-x-0 top-[72px] border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-lg sm:px-6 lg:hidden"
            >
              <nav aria-label="Mobile navigation" className="divide-y divide-[var(--border)]">
                {NAV_ITEMS.map((item) => {
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleSelect(item.id)}
                      className={`flex w-full items-center justify-between py-3 text-left text-base font-medium transition-colors duration-200 ${
                        active
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--ink)] hover:text-[var(--accent)]'
                      }`}
                    >
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
