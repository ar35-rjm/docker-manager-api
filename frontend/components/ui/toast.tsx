"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AlertIcon, CheckIcon, XIcon } from "@/components/icons";

type ToastKind = "success" | "error" | "warning";
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, message }]);
      // Errors stay a little longer so they can be read.
      setTimeout(() => dismiss(id), kind === "success" ? 4000 : 7000);
    },
    [dismiss],
  );

  const [apiValue] = useState<ToastApi>(() => ({
    success: (m) => push("success", m),
    error: (m) => push("error", m),
    warning: (m) => push("warning", m),
  }));

  return (
    <ToastContext.Provider value={apiValue}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto sm:w-96"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`animate-fade-up pointer-events-auto flex w-full items-start gap-3 rounded-lg border bg-card p-3 text-sm shadow-xl shadow-black/40 ${
              { error: "border-destructive/50", warning: "border-warning/50", success: "border-accent/40" }[t.kind]
            }`}
          >
            <span
              className={`mt-0.5 ${{ error: "text-destructive", warning: "text-warning", success: "text-accent" }[t.kind]}`}
            >
              {t.kind === "success" ? <CheckIcon /> : <AlertIcon />}
            </span>
            <p className="min-w-0 flex-1 break-words">{t.message}</p>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="-m-1 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <XIcon size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
