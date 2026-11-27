"use client";

import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { ApiError } from "@/lib/api";
import { ErrorView, describeError } from "@/lib/errorMessages";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useFocusTrap } from "@/components/products/useFocusTrap";

interface ToastAction {
  label: string;
  run: () => void;
}

interface Toast {
  id: number;
  kind: "success" | "warn";
  text: string;
  action?: ToastAction;
}

interface ErrorState {
  view: ErrorView;
  onRetry?: () => void;
}

interface NotifyCtx {
  /** Opens the error popup (a 401 also drops the admin back to guest). Aborted requests are ignored. */
  error(err: unknown, opts?: { onRetry?: () => void }): void;
  success(text: string): void;
  warn(text: string, action?: ToastAction): void;
}

const noop = () => {};
const NotifyContext = createContext<NotifyCtx>({ error: noop, success: noop, warn: noop });

export function useNotify(): NotifyCtx {
  return useContext(NotifyContext);
}

const TOAST_MS = 5000;
const TOAST_ACTION_MS = 10000;

export function NotifyProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const { expire } = useAuth();
  const [errorState, setErrorState] = useState<ErrorState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const langRef = useRef(lang);
  langRef.current = lang;

  const dismissToast = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: Toast["kind"], text: string, action?: ToastAction) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, kind, text, action }]);
      timers.current.set(id, setTimeout(() => dismissToast(id), action ? TOAST_ACTION_MS : TOAST_MS));
    },
    [dismissToast],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearTimeout(t));
  }, []);

  const error = useCallback(
    (err: unknown, opts?: { onRetry?: () => void }) => {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError && err.status === 401) expire();
      setErrorState({ view: describeError(err, langRef.current), onRetry: opts?.onRetry });
    },
    [expire],
  );
  const success = useCallback((text: string) => pushToast("success", text), [pushToast]);
  const warn = useCallback((text: string, action?: ToastAction) => pushToast("warn", text, action), [pushToast]);
  const value = useMemo(() => ({ error, success, warn }), [error, success, warn]);

  return (
    <NotifyContext.Provider value={value}>
      {children}
      <ToastStack toasts={toasts} onDismiss={dismissToast} lang={lang} />
      <ErrorDialog state={errorState} onClose={() => setErrorState(null)} lang={lang} />
    </NotifyContext.Provider>
  );
}

function ToastStack({ toasts, onDismiss, lang }: { toasts: Toast[]; onDismiss: (id: number) => void; lang: "vi" | "en" }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[210] flex flex-col gap-2 w-[min(24rem,calc(100vw-2rem))]" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={
            "flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-lg text-[13px] bg-white " +
            (t.kind === "success" ? "border-green-200 text-stone-700" : "border-amber-300 text-stone-700")
          }
        >
          {t.kind === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
          ) : (
            <Info className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <div>{t.text}</div>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action?.run();
                  onDismiss(t.id);
                }}
                className="mt-1.5 text-[12px] font-bold text-green-700 hover:text-green-800 underline cursor-pointer"
              >
                {t.action.label}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label={lang === "vi" ? "Đóng thông báo" : "Dismiss"}
            className="text-stone-400 hover:text-stone-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

function ErrorDialog({ state, onClose, lang }: { state: ErrorState | null; onClose: () => void; lang: "vi" | "en" }) {
  const open = state !== null;
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef, open);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    // capture: Esc closes this popup first, not the modal beneath it
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      trigger?.focus?.();
    };
  }, [open, onClose]);

  if (!state) return null;
  const { view, onRetry } = state;
  const vi = lang === "vi";
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="notify-title" aria-describedby="notify-body">
      <div className="absolute inset-0 bg-stone-900/60 backdrop-blur-sm" onClick={onClose} />
      <div ref={panelRef} className="relative w-full max-w-md bg-white border border-stone-200 rounded-[2rem] shadow-2xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="notify-title" className="text-[18px] font-black text-stone-800 tracking-tight">
              {view.title}
            </h2>
            <p id="notify-body" className="mt-2 text-[14px] text-stone-600 break-words">
              {view.body}
            </p>
            <p className="mt-2 text-[13px] font-semibold text-stone-700">{view.action}</p>
            <p className="mt-3 text-[11px] text-stone-400 break-all">
              {vi ? "Mã lỗi" : "Error code"}: {view.code}
              {view.requestId ? " · " + (vi ? "Mã yêu cầu" : "Request id") + ": " + view.requestId : ""}
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRetry();
              }}
              className="px-5 py-2.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-[13px] font-bold cursor-pointer transition-colors"
            >
              {vi ? "Thử lại" : "Retry"}
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-full border border-stone-200 text-stone-700 hover:text-green-700 text-[13px] font-bold cursor-pointer transition-colors"
          >
            {vi ? "Đóng" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
