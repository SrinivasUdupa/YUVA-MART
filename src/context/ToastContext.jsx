import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, message, variant = 'info', duration = 4500 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, message, variant }]);
      if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
      }
      return id;
    },
    [removeToast]
  );

  const toast = {
    success: (title, message) => addToast({ title, message, variant: 'success' }),
    error: (title, message) => addToast({ title, message, variant: 'error', duration: 6500 }),
    info: (title, message) => addToast({ title, message, variant: 'info' }),
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((item) => {
          const styles = {
            success: 'border-emerald-200 bg-white text-emerald-900',
            error: 'border-red-200 bg-white text-red-900',
            info: 'border-slate-200 bg-white text-[#222222]',
          }[item.variant];
          const Icon = item.variant === 'success' ? CheckCircle2 : item.variant === 'error' ? AlertCircle : Info;
          const iconColor =
            item.variant === 'success'
              ? 'text-emerald-600'
              : item.variant === 'error'
                ? 'text-red-600'
                : 'text-[#FF6500]';

          return (
            <div
              key={item.id}
              role="status"
              className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${styles}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                {item.title && <p className="font-semibold">{item.title}</p>}
                {item.message && <p className="mt-0.5 text-slate-600">{item.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => removeToast(item.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
