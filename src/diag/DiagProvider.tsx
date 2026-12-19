import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import {
  MAX_DIAG_ENTRIES,
  type DiagDiscovery,
  type DiagEntry,
  type DiagErrorInfo,
  type DiagLevel,
  type DiscoveryStatus,
  type SocketDiagEvent,
} from './diagnostics';
import { clearReportFile } from './ReportShare';

/** Провайдер диагностики: журнал, последняя ошибка, автопоиск, перехват сбоев. */
export type DiagContextValue = {
  entries: DiagEntry[];
  lastError: DiagErrorInfo | null;
  discovery: DiagDiscovery;
  refreshedAt: number;
  log: (level: DiagLevel, message: string) => void;
  recordError: (message: string) => void;
  setDiscovery: (status: DiscoveryStatus, detail?: string | null) => void;
  clear: () => void;
  refresh: () => void;
  onTelemetryEvent: (event: SocketDiagEvent) => void;
};

const INITIAL_DISCOVERY: DiagDiscovery = { status: 'idle', detail: null, at: null };

const DiagContext = createContext<DiagContextValue | null>(null);

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return String(error);
}

function consoleText(args: unknown[]): string {
  return args
    .map((arg) => {
      if (arg instanceof Error) return arg.message;
      if (typeof arg === 'string') return arg;
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type ErrorUtilsLike = {
  getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
};

export function DiagProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<DiagEntry[]>([]);
  const [lastError, setLastError] = useState<DiagErrorInfo | null>(null);
  const [discovery, setDiscoveryState] = useState<DiagDiscovery>(INITIAL_DISCOVERY);
  const [refreshedAt, setRefreshedAt] = useState(() => Date.now());
  const nextId = useRef(0);
  const discoveryRef = useRef<DiagDiscovery>(INITIAL_DISCOVERY);
  const socketOpen = useRef(false);

  const append = useCallback((level: DiagLevel, message: string, at = Date.now()) => {
    const id = nextId.current + 1;
    nextId.current = id;
    setEntries((previous) => {
      const last = previous[previous.length - 1];
      if (last && last.level === level && last.message === message) return previous;
      const next = [...previous, { id, at, level, message }];
      return next.length > MAX_DIAG_ENTRIES
        ? next.slice(next.length - MAX_DIAG_ENTRIES)
        : next;
    });
  }, []);

  const recordError = useCallback(
    (message: string) => {
      const at = Date.now();
      append('error', message, at);
      setLastError({ at, message });
    },
    [append],
  );

  const log = useCallback(
    (level: DiagLevel, message: string) => {
      const at = Date.now();
      append(level, message, at);
      if (level === 'error') setLastError({ at, message });
    },
    [append],
  );

  const setDiscovery = useCallback(
    (status: DiscoveryStatus, detail?: string | null) => {
      const previous = discoveryRef.current;
      const at = Date.now();
      const next: DiagDiscovery = {
        status,
        detail: detail ?? null,
        at: status === 'idle' ? null : at,
      };
      discoveryRef.current = next;
      setDiscoveryState(next);

      if (status === 'found' && previous.status !== 'found') {
        append('info', `Автопоиск ПК нашёл сервер: ${detail ?? 'да'}`);
      } else if (status === 'not-found' && previous.status !== 'not-found') {
        append('warn', detail ?? 'Автопоиск: ПК в сети не найден');
      } else if (status === 'error' && previous.status !== 'error') {
        const message = detail ?? 'ошибка автопоиска';
        append('error', `Автопоиск ПК: ${message}`);
        setLastError({ at, message: `Автопоиск ПК: ${message}` });
      }
    },
    [append],
  );

  const onTelemetryEvent = useCallback(
    (event: SocketDiagEvent) => {
      if (event.type === 'open') {
        socketOpen.current = true;
        append('info', `Связь с ПК установлена: ${event.url}`);
        return;
      }

      if (event.type === 'bad-message') {
        append('warn', `Сервер прислал некорректные данные: ${event.message ?? 'не JSON'}`);
        return;
      }

      const wasOpen = socketOpen.current;
      socketOpen.current = false;
      const code = event.code ?? 0;
      const reason = event.reason ? `: ${event.reason}` : '';

      if (code === 1000) {
        append('info', `Соединение с ПК закрыто (код 1000): ${event.url}`);
        return;
      }

      recordError(
        wasOpen
          ? `Связь с ПК потеряна (код ${code}${reason}): ${event.url}`
          : `ПК не отвечает (код ${code}${reason}): ${event.url}`,
      );
    },
    [append, recordError],
  );

  const clear = useCallback(() => {
    setEntries([]);
    setLastError(null);
    discoveryRef.current = INITIAL_DISCOVERY;
    setDiscoveryState(INITIAL_DISCOVERY);
    void clearReportFile();
    setRefreshedAt(Date.now());
  }, []);

  const refresh = useCallback(() => {
    setRefreshedAt(Date.now());
  }, []);

  // Автоматический перехват критических ошибок: JS-исключения и console.error.
  useEffect(() => {
    const onGlobalError = (error: unknown, isFatal?: boolean) => {
      const text = errorMessage(error);
      recordError(`Критическая ошибка${isFatal ? ' (fatal)' : ''}: ${text}`);
    };

    const originalConsoleError = console.error;
    const consoleError = ((...args: unknown[]) => {
      const text = consoleText(args);
      if (text) recordError(`console.error: ${text}`.slice(0, 600));
      (originalConsoleError as (...data: unknown[]) => void).apply(console, args);
    }) as typeof console.error;
    console.error = consoleError;

    const win = typeof window !== 'undefined' ? window : null;
    const onWindowError = (event: ErrorEvent) => {
      onGlobalError(event.error ?? event.message, false);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      onGlobalError(event.reason, false);
    };
    if (win && Platform.OS === 'web') {
      win.addEventListener('error', onWindowError);
      win.addEventListener('unhandledrejection', onRejection);
    }

    const errorUtils = (globalThis as typeof globalThis & { ErrorUtils?: ErrorUtilsLike })
      .ErrorUtils;
    const previousHandler = errorUtils?.getGlobalHandler?.();
    if (Platform.OS !== 'web' && errorUtils?.setGlobalHandler) {
      errorUtils.setGlobalHandler((error, isFatal) => {
        onGlobalError(error, isFatal);
        if (previousHandler) previousHandler(error, isFatal);
      });
    }

    return () => {
      console.error = originalConsoleError;
      if (win && Platform.OS === 'web') {
        win.removeEventListener('error', onWindowError);
        win.removeEventListener('unhandledrejection', onRejection);
      }
      if (Platform.OS !== 'web' && errorUtils?.setGlobalHandler && previousHandler) {
        errorUtils.setGlobalHandler(previousHandler);
      }
    };
  }, [append, recordError]);

  const value = useMemo<DiagContextValue>(
    () => ({
      entries,
      lastError,
      discovery,
      refreshedAt,
      log,
      recordError,
      setDiscovery,
      clear,
      refresh,
      onTelemetryEvent,
    }),
    [entries, lastError, discovery, refreshedAt, log, recordError, setDiscovery, clear, refresh, onTelemetryEvent],
  );

  return <DiagContext.Provider value={value}>{children}</DiagContext.Provider>;
}

export function useDiag(): DiagContextValue {
  const context = useContext(DiagContext);
  if (!context) {
    throw new Error('useDiag используется вне DiagProvider');
  }
  return context;
}
