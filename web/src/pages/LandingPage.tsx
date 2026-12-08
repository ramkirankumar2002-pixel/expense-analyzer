import { useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Play } from '@phosphor-icons/react';
import { StatementUploader } from '../components/StatementUploader';
import { formatPct } from '../lib/format';
import { useWorkspace } from '../state/workspace';
import type { PageId } from '../types/api';

interface NarrationSample {
  id: string;
  label: string;
  raw: string;
  masked: string;
  rule: string;
  output: string;
}

const NARRATION_SAMPLES: NarrationSample[] = [
  {
    id: 'swiggy-upi',
    label: 'Swiggy UPI',
    raw: 'UPI/418273650192/Swiggy/swiggy@ybl',
    masked: 'UPI/[ref]/Swiggy/[upi]',
    rule: 'Keyword match (Swiggy)',
    output: 'Food',
  },
  {
    id: 'imps-p2p',
    label: 'IMPS person transfer',
    raw: 'IMPS/P2P/998120341009/Rahul Sharma',
    masked: 'IMPS/P2P/[ref]/Rahul Sharma',
    rule: 'Person transfer detector',
    output: 'Transfers',
  },
  {
    id: 'neft-salary',
    label: 'NEFT salary credit',
    raw: 'NEFT CR-SALARY-APEX SYSTEMS NOV',
    masked: 'NEFT CR-SALARY-APEX SYSTEMS NOV',
    rule: 'Credit classifier',
    output: 'Income',
  },
  {
    id: 'blinkit-pos',
    label: 'Blinkit card POS',
    raw: 'POS 4182099412 BLINKIT GROCERY BLR',
    masked: 'POS [ref] BLINKIT GROCERY BLR',
    rule: 'Local TF-IDF + Logistic Regression',
    output: 'Groceries',
  },
];

const PRIVACY_PILLARS = [
  {
    title: 'Mask identifiers during parsing',
    body: 'UPI handles and long account or reference numbers are replaced during CSV and Excel parsing before a single row reaches the workspace.',
  },
  {
    title: 'Run rules and ML locally in Python',
    body: 'Multi-bank merging, duplicate removal, typo-tolerant Indian merchant rules, and local TF-IDF plus Logistic Regression classification run strictly on your device.',
  },
  {
    title: 'Send aggregates only when you request a summary',
    body: 'Optional Gemini monthly narratives and voice playback receive only rounded category totals, percentages, and transaction counts. Merchant names stay local.',
  },
];

const FOOTER_LINKS: { id: PageId; label: string }[] = [
  { id: 'landing', label: 'Overview' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'insights', label: 'Insights' },
  { id: 'goals', label: 'Goals' },
  { id: 'model', label: 'Model' },
];

export function LandingPage() {
  const { navigate, handleLoadSample, loadingSample, openUploadModal, state } = useWorkspace();
  const reducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);

  const activeSample = NARRATION_SAMPLES[activeIndex];

  const hybridAcc = state?.model.scores.hybrid
    ? formatPct(state.model.scores.hybrid * 100, 1)
    : '75.0%';
  const mlOnlyAcc = state?.model.scores.ml_only
    ? formatPct(state.model.scores.ml_only * 100, 1)
    : '65.6%';

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setActiveIndex((index + 1) % NARRATION_SAMPLES.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setActiveIndex((index - 1 + NARRATION_SAMPLES.length) % NARRATION_SAMPLES.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(NARRATION_SAMPLES.length - 1);
    }
  };

  const capabilities: {
    title: string;
    body: string;
    links: { label: string; target: PageId }[];
    wide?: boolean;
  }[] = [
    {
      title: 'Combine accounts without double counting',
      body: 'Merge CSV and Excel exports from multiple banks or UPI apps. Overlapping rows inside the same account drop out automatically, and cross-account debits and credits within 2 days pair as self transfers.',
      links: [{ label: 'Open Dashboard', target: 'dashboard' }],
    },
    {
      title: 'Improve accuracy with one-click corrections',
      body: `Edit any debit category inline and retrain the local TF-IDF and Logistic Regression classifier on your saved edits. On 436 unseen messy narrations, the hybrid pipeline reaches ${hybridAcc} versus ${mlOnlyAcc} for ML alone.`,
      links: [
        { label: 'Open Transactions', target: 'transactions' },
        { label: 'Inspect Model', target: 'model' },
      ],
    },
    {
      title: 'Spot unusual spends and recurring bills early',
      body: 'Isolation Forest flags unusually large debits, cadence detection surfaces 30-day recurring charges, and linear projections estimate where monthly spending is headed.',
      links: [{ label: 'Open Insights', target: 'insights' }],
    },
    {
      title: 'Plan savings goals with realistic cuts',
      body: 'Track target amounts against your 3-month average monthly savings. When a goal falls behind schedule, discretionary cut suggestions stay capped at 50% per category.',
      links: [{ label: 'Open Goals', target: 'goals' }],
    },
    {
      title: 'Share summaries in three languages or print HTML',
      body: 'Generate concise monthly Gemini recaps with optional WAV voice playback in English, Hindi, or Hinglish, and download a self-contained printable HTML report.',
      links: [{ label: 'Open Insights', target: 'insights' }],
      wide: true,
    },
  ];

  return (
    <div className="bg-[var(--ground)] text-[var(--ink)]">
      <section className="mx-auto max-w-[1320px] px-4 pt-8 pb-16 sm:px-6 sm:pt-12 sm:pb-20 lg:px-8">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-[90%] text-center"
        >
          <h1 className="font-display mx-auto text-[clamp(3rem,6.8vw,5.75rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-[var(--ink)]">
            Every rupee, accounted for.
          </h1>
          <p className="mx-auto mt-5 max-w-[52ch] text-base leading-relaxed text-[var(--ink-muted)] md:text-lg">
            Drop Indian bank or UPI statements. Private local classification, clear monthly trends,
            and grounded forecasts.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-5">
            <button
              type="button"
              disabled={loadingSample}
              onClick={() => void handleLoadSample()}
              className="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-6 text-base font-medium text-[var(--accent-ink)] transition-colors duration-200 hover:bg-[var(--accent-hover)] disabled:opacity-50"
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
        </motion.div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reducedMotion ? 0 : 0.44,
            delay: reducedMotion ? 0 : 0.06,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-10"
        >
          <img
            src="/images/hero-stage.jpg"
            alt="Architectural alabaster stone blocks and clear fluted glass casting deep cobalt morning shadows"
            className="aspect-[16/9] max-h-[470px] w-full rounded-sm object-cover object-center"
          />
        </motion.div>
      </section>

      <section className="bg-[var(--marine)] py-20 text-[var(--marine-ink)] lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--marine-ink)] sm:text-4xl">
            How messy bank lines turn into clarity.
          </h2>
          <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-[var(--marine-muted)]">
            Select a real bank narration to inspect what happens locally before a single chart
            renders.
          </p>

          <div
            role="tablist"
            aria-label="Sample Indian bank narrations"
            className="mt-10 flex flex-wrap gap-x-7 gap-y-2 border-b border-[var(--marine-border)]"
          >
            {NARRATION_SAMPLES.map((sample, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={sample.id}
                  id={`decoder-tab-${sample.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls="decoder-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveIndex(index)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={`relative whitespace-nowrap pb-3.5 text-sm font-medium transition-colors duration-200 ${
                    selected
                      ? 'text-[var(--marine-ink)]'
                      : 'text-[var(--marine-muted)] hover:text-[var(--marine-ink)]'
                  }`}
                >
                  <span>{sample.label}</span>
                  {selected && (
                    <motion.span
                      layoutId={reducedMotion ? undefined : 'decoder-tab-underline'}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                      }
                      className="absolute inset-x-0 -bottom-px h-[2px] bg-[#60A5FA]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeSample.id}
              id="decoder-panel"
              role="tabpanel"
              aria-labelledby={`decoder-tab-${activeSample.id}`}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="pt-8"
            >
              <div className="pb-7">
                <p className="text-sm text-[var(--marine-muted)]">Raw bank narration</p>
                <p className="font-num mt-1.5 break-all text-base font-medium text-[var(--marine-ink)] sm:break-normal">
                  {activeSample.raw}
                </p>
              </div>

              <div className="grid grid-cols-1 divide-y divide-[var(--marine-border)] border-t border-[var(--marine-border)] md:grid-cols-3 md:divide-x md:divide-y-0">
                <div className="py-6 md:pr-8">
                  <p className="text-sm text-[var(--marine-muted)]">Masked on parse</p>
                  <p className="font-num mt-2 break-all text-base font-medium text-[var(--marine-ink)] sm:break-normal">
                    {activeSample.masked}
                  </p>
                </div>

                <div className="py-6 md:px-8">
                  <p className="text-sm text-[var(--marine-muted)]">Classification rule</p>
                  <p className="mt-2 text-base font-medium text-[var(--marine-ink)]">
                    {activeSample.rule}
                  </p>
                </div>

                <div className="py-6 md:pl-8">
                  <p className="text-sm text-[var(--marine-muted)]">Assigned output</p>
                  <p className="font-display mt-2 text-base font-semibold text-[#60A5FA]">
                    {activeSample.output}
                  </p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
          Built for real Indian statements.
        </h2>

        <div className="mt-12 grid grid-cols-1 gap-x-12 md:grid-cols-2">
          {capabilities.map((item) => (
            <div
              key={item.title}
              className={`flex flex-col justify-between border-t border-[var(--border)] pt-7 pb-10 ${
                item.wide ? 'md:col-span-2' : ''
              }`}
            >
              <div>
                <h3 className="text-base font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  {item.title}
                </h3>
                <p className="mt-2.5 max-w-[58ch] text-base leading-relaxed text-[var(--ink-muted)]">
                  {item.body}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-6">
                {item.links.map((link) => (
                  <button
                    key={link.label}
                    type="button"
                    onClick={() => navigate(link.target)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors duration-200 hover:text-[var(--accent)] hover:decoration-[var(--accent)]"
                  >
                    <span>{link.label}</span>
                    <ArrowRight size={14} weight="regular" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-[var(--border)] py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <img
                src="/images/privacy-architecture.jpg"
                alt="Matte architectural stone and ribbed optical glass refracting cool cobalt light"
                className="aspect-[4/3] w-full rounded-sm object-cover"
              />
            </div>

            <div className="lg:col-span-7">
              <h2 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
                Raw statements stay on your machine.
              </h2>

              <div className="mt-8 divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {PRIVACY_PILLARS.map((pillar) => (
                  <div key={pillar.title} className="py-6">
                    <h3 className="text-base font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {pillar.title}
                    </h3>
                    <p className="mt-2 max-w-[60ch] text-base leading-relaxed text-[var(--ink-muted)]">
                      {pillar.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--border)] bg-[var(--subtle)] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">
            Start with your own statement.
          </h2>
          <p className="mt-3 max-w-[58ch] text-base leading-relaxed text-[var(--ink-muted)]">
            Upload one or more CSV or Excel files directly below. Unfamiliar description column
            headers can be mapped inline without editing the spreadsheet.
          </p>

          <div className="mt-8">
            <StatementUploader showSampleButton />
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--border)] py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div>
            <p className="font-display text-base font-semibold tracking-[-0.02em] text-[var(--ink)]">
              Expense Analyzer
            </p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Local-first statement analysis. UPI IDs and account numbers are masked during parsing.
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-6">
            {FOOTER_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigate(link.id)}
                className="text-sm font-medium text-[var(--ink-muted)] transition-colors duration-200 hover:text-[var(--ink)]"
              >
                {link.label}
              </button>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
