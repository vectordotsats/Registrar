"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { CircleCheck, CircleX, X } from "lucide-react";

// Short confirmation messages after an action, e.g.
// "Recorded 7 bags of Garri into Main Store". Sits above the bottom nav on
// phones, bottom-right on desktop, and disappears on its own.
type Kind = "success" | "error";
interface Toast {
  id: number;
  message: string;
  kind: Kind;
  leaving?: boolean;
}

const ToastContext = createContext<(message: string, kind?: Kind) => void>(
  () => {},
);

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 200);
  }, []);

  const show = useCallback(
    (message: string, kind: Kind = "success") => {
      const id = nextId.current++;
      // Keep at most 3 on screen
      setToasts((t) => [...t.slice(-2), { id, message, kind }]);
      setTimeout(() => dismiss(id), kind === "error" ? 5000 : 3500);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="fixed z-[60] left-4 right-4 bottom-24 lg:left-auto lg:right-6 lg:bottom-6 lg:w-96 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`toast pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3 shadow-lg text-sm text-white ${
              t.kind === "error" ? "bg-red-600" : "bg-gray-900"
            } ${t.leaving ? "toast-leave" : ""}`}
          >
            {t.kind === "error" ? (
              <CircleX size={18} className="shrink-0 mt-px text-white/90" />
            ) : (
              <CircleCheck size={18} className="shrink-0 mt-px text-green-400" />
            )}
            <p className="flex-1 leading-snug">{t.message}</p>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss"
              className="shrink-0 -mr-1 p-0.5 text-white/60 hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
