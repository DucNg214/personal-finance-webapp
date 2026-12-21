import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { ToastContext, type ToastVariant } from './toastContextStore';

interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (
      variant: ToastVariant,
      title: string,
      description?: string,
      durationMs = 5000,
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, variant, title, description }]);
      setTimeout(() => removeToast(id), durationMs);
    },
    [removeToast],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex max-w-sm flex-col gap-2.5 sm:left-auto sm:right-4">
        {toasts.map((toast) => {
          const styles =
            toast.variant === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : toast.variant === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-rose-200 bg-rose-50 text-rose-950';

          const Icon =
            toast.variant === 'success'
              ? CheckCircle2
              : toast.variant === 'warning'
                ? AlertTriangle
                : XCircle;

          const iconColor =
            toast.variant === 'success'
              ? 'text-emerald-600'
              : toast.variant === 'warning'
                ? 'text-amber-600'
                : 'text-rose-600';

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-lg transition-all ${styles}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs opacity-90">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => removeToast(toast.id)}
                className="rounded p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
