import { createContext, useContext } from 'react';

export type ToastVariant = 'success' | 'warning' | 'error';

export interface ToastContextValue {
  showToast: (
    variant: ToastVariant,
    title: string,
    description?: string,
    durationMs?: number,
  ) => void;
}

export const ToastContext = createContext<ToastContextValue | undefined>(
  undefined,
);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
