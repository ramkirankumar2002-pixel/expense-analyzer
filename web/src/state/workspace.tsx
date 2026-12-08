import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, fetchState, loadSample } from '../lib/api';
import type { AppState, PageId } from '../types/api';

export type ThemeMode = 'light' | 'dark';
export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

const VALID_PAGES: PageId[] = [
  'landing',
  'dashboard',
  'transactions',
  'insights',
  'goals',
  'model',
];

function parseHashToPage(hash: string): PageId {
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (!cleaned) return 'landing';
  return VALID_PAGES.includes(cleaned as PageId) ? (cleaned as PageId) : 'landing';
}

function pageToHash(page: PageId): string {
  return page === 'landing' ? '#/' : `#/${page}`;
}

function getInitialTheme(): ThemeMode {
  if (typeof window !== 'undefined') {
    try {
      return window.localStorage.getItem('ea-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      // Ignore storage access errors and fall back to DOM class.
    }
  }
  if (typeof document !== 'undefined') {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }
  return 'light';
}

interface WorkspaceContextValue {
  page: PageId;
  navigate: (next: PageId) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  state: AppState | null;
  loadingState: boolean;
  loadingSample: boolean;
  error: string | null;
  uploadModalOpen: boolean;
  openUploadModal: () => void;
  closeUploadModal: () => void;
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: string) => void;
  refreshState: () => Promise<void>;
  handleLoadSample: () => Promise<void>;
  handleStateUpdated: (nextState: AppState, navigateToDashboard?: boolean) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageId>(() =>
    typeof window !== 'undefined' ? parseHashToPage(window.location.hash) : 'landing',
  );
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [state, setState] = useState<AppState | null>(null);
  const [loadingState, setLoadingState] = useState(true);
  const [loadingSample, setLoadingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast],
  );

  const navigate = useCallback((next: PageId) => {
    setPage(next);
    const targetHash = pageToHash(next);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setPage(parseHashToPage(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('ea-theme', next);
      } catch {
        // Ignore storage quota or private mode restrictions.
      }
      return next;
    });
  }, []);

  const refreshState = useCallback(async () => {
    try {
      setError(null);
      const data = await fetchState();
      setState(data);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to reach the local backend server.';
      setError(message);
    } finally {
      setLoadingState(false);
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const handleStateUpdated = useCallback(
    (nextState: AppState, navigateToDashboard = false) => {
      setState(nextState);
      setError(null);
      if (navigateToDashboard) {
        navigate('dashboard');
      }
    },
    [navigate],
  );

  const handleLoadSample = useCallback(async () => {
    try {
      setLoadingSample(true);
      const nextState = await loadSample();
      handleStateUpdated(nextState, true);
      pushToast(`Loaded sample statement (${nextState.row_count} transactions).`, 'success');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Could not load sample statement.';
      pushToast(message, 'error');
    } finally {
      setLoadingSample(false);
    }
  }, [handleStateUpdated, pushToast]);

  const openUploadModal = useCallback(() => setUploadModalOpen(true), []);
  const closeUploadModal = useCallback(() => setUploadModalOpen(false), []);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      page,
      navigate,
      theme,
      toggleTheme,
      state,
      loadingState,
      loadingSample,
      error,
      uploadModalOpen,
      openUploadModal,
      closeUploadModal,
      toasts,
      pushToast,
      dismissToast,
      refreshState,
      handleLoadSample,
      handleStateUpdated,
    }),
    [
      page,
      navigate,
      theme,
      toggleTheme,
      state,
      loadingState,
      loadingSample,
      error,
      uploadModalOpen,
      openUploadModal,
      closeUploadModal,
      toasts,
      pushToast,
      dismissToast,
      refreshState,
      handleLoadSample,
      handleStateUpdated,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
