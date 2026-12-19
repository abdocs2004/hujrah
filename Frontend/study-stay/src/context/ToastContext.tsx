import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';
import { cx } from '../lib/cx';

type Tone = 'success' | 'error' | 'info' | 'warn';
interface ToastItem { id: number; tone: Tone; message: string }
interface ToastApi { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void; warn: (m: string) => void }

const ToastContext = createContext<ToastApi | null>(null);
const icons = { success: CheckCircle2, error: XCircle, info: Info, warn: TriangleAlert };
const tones: Record<Tone, string> = {
  success: 'border-ok-600/30 bg-white text-ink-900 [&_svg]:text-ok-600',
  error: 'border-bad-600/30 bg-white text-ink-900 [&_svg]:text-bad-600',
  info: 'border-brand-500/30 bg-white text-ink-900 [&_svg]:text-brand-600',
  warn: 'border-sand-500/40 bg-white text-ink-900 [&_svg]:text-sand-600',
};

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const push = useCallback((tone: Tone, message: string) => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current.slice(-3), { id, tone, message }]);
    window.setTimeout(() => dismiss(id), tone === 'error' ? 6500 : 4200);
  }, [dismiss]);
  const api = useMemo<ToastApi>(() => ({
    success: (m) => push('success', m), error: (m) => push('error', m), info: (m) => push('info', m), warn: (m) => push('warn', m),
  }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[2000] flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
        {items.map((item) => {
          const Icon = icons[item.tone];
          return (
            <div key={item.id} className={cx('anim-pop pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border p-3.5 shadow-lift', tones[item.tone])}>
              <Icon size={20} className="mt-0.5 shrink-0" />
              <p className="flex-1 text-sm font-medium leading-6">{item.message}</p>
              <button type="button" onClick={() => dismiss(item.id)} aria-label="إغلاق" className="text-ink-400 hover:text-ink-700"><X size={16} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
};
