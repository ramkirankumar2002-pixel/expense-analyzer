import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CloudArrowUp,
  FileCsv,
  FileXls,
  Play,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { ApiError, previewLabels, uploadStatements } from '../lib/api';
import { useWorkspace } from '../state/workspace';
import type { MissingColumnPayload } from '../types/api';

interface StatementUploaderProps {
  onSuccess?: () => void;
  showSampleButton?: boolean;
  compact?: boolean;
}

export function StatementUploader({
  onSuccess,
  showSampleButton = false,
  compact = false,
}: StatementUploaderProps) {
  const { handleStateUpdated, handleLoadSample, loadingSample, pushToast } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [loadingLabels, setLoadingLabels] = useState(false);
  const [descriptionColumns, setDescriptionColumns] = useState<Record<string, string>>({});
  const [missingColumn, setMissingColumn] = useState<MissingColumnPayload | null>(null);
  const [selectedColumn, setSelectedColumn] = useState('');
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    setError(null);
    setMissingColumn(null);
    setSelectedColumn('');
    setDescriptionColumns({});
    setFiles(incoming);

    if (incoming.length > 1) {
      setLoadingLabels(true);
      try {
        const preview = await previewLabels(incoming);
        setLabels(preview.map((item) => item.default_label));
      } catch {
        setLabels(incoming.map((file) => file.name.replace(/\.[^.]+$/, '')));
      } finally {
        setLoadingLabels(false);
      }
    } else {
      setLabels([]);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const list = event.target.files ? Array.from(event.target.files) : [];
    void applyFiles(list);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const dropped = Array.from(event.dataTransfer.files);
    void applyFiles(dropped);
  };

  const removeFile = (index: number) => {
    const nextFiles = files.filter((_, i) => i !== index);
    setFiles(nextFiles);
    setMissingColumn(null);
    setSelectedColumn('');
    setError(null);
    if (nextFiles.length > 1) {
      setLabels((prev) => prev.filter((_, i) => i !== index));
    } else {
      setLabels([]);
    }
  };

  const submitFiles = async (overrideDescCols?: Record<string, string>) => {
    if (files.length === 0) return;
    setSubmitting(true);
    setError(null);

    const activeDescCols = overrideDescCols ?? descriptionColumns;
    const resolvedLabels = files.length > 1 ? labels : undefined;

    try {
      const nextState = await uploadStatements(files, resolvedLabels, activeDescCols);
      handleStateUpdated(nextState, true);

      if (nextState.upload_summary) {
        const { duplicates_removed, self_transfers } = nextState.upload_summary;
        pushToast(
          `Merged ${files.length} statements (${nextState.row_count} rows, ${duplicates_removed} duplicates removed, ${self_transfers} self transfers paired).`,
          'success',
        );
      } else {
        pushToast(`Loaded ${nextState.row_count} transactions from ${files[0].name}.`, 'success');
      }

      setFiles([]);
      setLabels([]);
      setDescriptionColumns({});
      setMissingColumn(null);
      setSelectedColumn('');
      onSuccess?.();
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 422 &&
        err.code === 'missing_column' &&
        err.columns &&
        err.file
      ) {
        setMissingColumn({
          code: 'missing_column',
          file: err.file,
          message: err.message,
          columns: err.columns,
        });
        setSelectedColumn('');
      } else {
        const message =
          err instanceof ApiError ? err.message : 'Unable to parse the selected statement.';
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmColumn = () => {
    if (!missingColumn || !selectedColumn) return;
    const nextMap = {
      ...descriptionColumns,
      [missingColumn.file]: selectedColumn,
    };
    setDescriptionColumns(nextMap);
    setMissingColumn(null);
    void submitFiles(nextMap);
  };

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`flex flex-col items-center justify-center rounded-sm border border-dashed text-center transition-colors duration-200 ${
          compact ? 'px-5 py-7' : 'px-6 py-11'
        } ${
          dragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          multiple
          onChange={handleFileChange}
          className="hidden"
          aria-label="Choose bank or UPI statement files"
        />
        <CloudArrowUp size={26} weight="regular" className="mb-3 text-[var(--accent)]" />
        <p className="text-base font-medium text-[var(--ink)]">
          Drop CSV or Excel statements here, or click to browse
        </p>
        <p className="mt-1.5 max-w-[54ch] text-sm text-[var(--ink-muted)]">
          Supports one or multiple bank and UPI exports (.csv, .xlsx, .xls). Processed locally in
          memory.
        </p>
      </div>

      {files.length > 0 && (
        <div className="divide-y divide-[var(--border)] rounded-sm border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <span className="font-num text-sm font-medium text-[var(--ink)]">
              Selected files ({files.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setFiles([]);
                setLabels([]);
                setMissingColumn(null);
                setError(null);
              }}
              className="text-sm font-medium text-[var(--ink-muted)] transition-colors duration-200 hover:text-[var(--ink)]"
            >
              Clear all
            </button>
          </div>

          {files.length > 1 && (
            <p className="px-4 py-2.5 text-sm text-[var(--ink-muted)]">
              Use the same label for two files from one account to remove overlapping rows.
            </p>
          )}

          <ul className="divide-y divide-[var(--border)]">
            {files.map((file, idx) => {
              const isCsv = file.name.toLowerCase().endsWith('.csv');
              return (
                <li
                  key={`${file.name}-${file.size}-${idx}`}
                  className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="shrink-0 text-[var(--accent)]">
                      {isCsv ? (
                        <FileCsv size={20} weight="regular" />
                      ) : (
                        <FileXls size={20} weight="regular" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-base font-medium text-[var(--ink)]">
                        {file.name}
                      </p>
                      <p className="font-num text-sm text-[var(--ink-muted)]">
                        {(file.size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {files.length > 1 && (
                      <input
                        type="text"
                        value={labels[idx] ?? ''}
                        disabled={loadingLabels}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLabels((prev) => prev.map((item, i) => (i === idx ? val : item)));
                        }}
                        aria-label={`Account label for ${file.name}`}
                        placeholder="Account label"
                        className="h-9 w-44 rounded-md border border-[var(--border)] bg-[var(--ground)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      aria-label={`Remove ${file.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] transition-colors duration-200 hover:bg-[var(--subtle)] hover:text-[var(--danger)]"
                    >
                      <Trash size={16} weight="regular" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {missingColumn && (
            <div className="space-y-3 bg-[var(--warning-soft)] px-4 py-4">
              <div className="flex items-start gap-2.5">
                <WarningCircle
                  size={18}
                  weight="regular"
                  className="mt-0.5 shrink-0 text-[var(--warning)]"
                />
                <div className="space-y-1 text-sm">
                  <p className="font-medium text-[var(--ink)]">
                    Pick the description column for {missingColumn.file}
                  </p>
                  <p className="text-[var(--ink-muted)]">{missingColumn.message}</p>
                </div>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <select
                  value={selectedColumn}
                  onChange={(e) => setSelectedColumn(e.target.value)}
                  className="h-10 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
                >
                  <option value="">Choose a column...</option>
                  {missingColumn.columns.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedColumn || submitting}
                  onClick={handleConfirmColumn}
                  className="h-10 whitespace-nowrap rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] transition-colors duration-200 hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {submitting ? 'Parsing...' : 'Continue upload'}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-[var(--danger-soft)] px-4 py-3.5 text-sm text-[var(--ink)]"
            >
              <WarningCircle
                size={18}
                weight="regular"
                className="mt-0.5 shrink-0 text-[var(--danger)]"
              />
              <span>{error}</span>
            </div>
          )}

          {!missingColumn && (
            <div className="flex flex-wrap items-center justify-end gap-3 px-4 py-3.5">
              <button
                type="button"
                disabled={submitting || loadingLabels}
                onClick={() => void submitFiles()}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-5 text-sm font-medium text-[var(--accent-ink)] transition-colors duration-200 hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <CloudArrowUp size={17} weight="regular" />
                {submitting ? 'Analyzing statement...' : 'Analyze statement'}
              </button>
            </div>
          )}
        </div>
      )}

      {showSampleButton && files.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
          <p className="text-sm text-[var(--ink-muted)]">
            No bank statement on hand? Explore the full workspace with synthetic Indian
            transactions.
          </p>
          <button
            type="button"
            disabled={loadingSample}
            onClick={() => {
              void handleLoadSample().then(() => onSuccess?.());
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-4 transition-colors duration-200 hover:text-[var(--accent-hover)] hover:decoration-[var(--accent-hover)] disabled:opacity-50"
          >
            <Play size={14} weight="regular" />
            <span>{loadingSample ? 'Loading sample...' : 'Try sample statement'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
