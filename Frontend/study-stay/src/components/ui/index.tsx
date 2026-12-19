import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Link, type LinkProps } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Info, Loader2, Star, TriangleAlert, X } from 'lucide-react';
import { cx } from '../../lib/cx';
import { imageUrl } from '../../lib/imageUrl';

/* ---------------- Button ---------------- */
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'soft' | 'dangerSoft';
type Size = 'sm' | 'md' | 'lg';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 shadow-sm',
  accent: 'bg-sand-400 text-ink-950 hover:bg-sand-300 active:bg-sand-500 shadow-sm',
  secondary: 'bg-white text-ink-800 border border-ink-200 hover:border-ink-300 hover:bg-ink-50',
  ghost: 'text-ink-700 hover:bg-ink-100',
  danger: 'bg-bad-600 text-white hover:bg-bad-700',
  soft: 'bg-brand-50 text-brand-800 hover:bg-brand-100',
  dangerSoft: 'bg-bad-50 text-bad-700 hover:bg-[#fbdcdc]',
};
const sizes: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5 rounded-lg',
  md: 'h-11 px-5 text-[15px] gap-2 rounded-xl',
  lg: 'h-13 px-7 text-base gap-2.5 rounded-2xl',
};
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', full = false) =>
  cx('inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]', variants[variant], sizes[size], full && 'w-full');

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size; loading?: boolean; full?: boolean }
export const Button = ({ variant = 'primary', size = 'md', loading, full, className, children, disabled, type = 'button', ...rest }: ButtonProps) => (
  <button type={type} disabled={disabled || loading} className={cx(buttonClass(variant, size, full), className)} {...rest}>
    {loading && <Loader2 size={16} className="animate-spin" />}
    {children}
  </button>
);

interface LinkButtonProps extends LinkProps { variant?: Variant; size?: Size; full?: boolean }
export const LinkButton = ({ variant = 'primary', size = 'md', full, className, ...rest }: LinkButtonProps) => (
  <Link className={cx(buttonClass(variant, size, full), className)} {...rest} />
);

export const IconButton = ({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button type="button" aria-label={label} title={label} className={cx('inline-grid h-10 w-10 place-items-center rounded-xl text-ink-600 transition hover:bg-ink-100 hover:text-ink-900', className)} {...rest}>{children}</button>
);

/* ---------------- Forms ---------------- */
interface FieldProps { label?: string; hint?: string; error?: string | null; required?: boolean; children: ReactNode; className?: string; htmlFor?: string }
export const Field = ({ label, hint, error, required, children, className, htmlFor }: FieldProps) => (
  <div className={cx('flex flex-col gap-1.5', className)}>
    {label && (
      <label htmlFor={htmlFor} className="text-sm font-semibold text-ink-800">
        {label}{required && <span className="ms-1 text-bad-600">*</span>}
      </label>
    )}
    {children}
    {error ? (
      <p role="alert" className="flex items-center gap-1.5 text-[13px] font-medium text-bad-600"><AlertCircle size={14} />{error}</p>
    ) : hint ? <p className="text-[13px] text-ink-500">{hint}</p> : null}
  </div>
);

const controlBase = 'w-full rounded-xl border bg-white px-3.5 text-[15px] text-ink-900 placeholder:text-ink-400 transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-ink-50 disabled:text-ink-500';
const controlState = (error?: boolean) => (error ? 'border-bad-600 focus:border-bad-600 focus:ring-bad-600/15' : 'border-ink-200 hover:border-ink-300');

interface InputProps extends InputHTMLAttributes<HTMLInputElement> { invalid?: boolean; startIcon?: ReactNode }
export const Input = forwardRef<HTMLInputElement, InputProps>(({ invalid, startIcon, className, ...rest }, ref) => (
  <div className="relative">
    {startIcon && <span className="pointer-events-none absolute inset-y-0 start-3.5 grid place-items-center text-ink-400">{startIcon}</span>}
    <input ref={ref} className={cx(controlBase, controlState(invalid), 'h-11', startIcon ? 'ps-10' : '', className)} {...rest} />
  </div>
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(({ invalid, className, ...rest }, ref) => (
  <textarea ref={ref} className={cx(controlBase, controlState(invalid), 'min-h-28 resize-y py-3 leading-7', className)} {...rest} />
));
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(({ invalid, className, children, ...rest }, ref) => (
  <div className="relative">
    <select ref={ref} className={cx(controlBase, controlState(invalid), 'h-11 appearance-none pe-9', className)} {...rest}>{children}</select>
    <ChevronDown size={16} className="pointer-events-none absolute inset-y-0 end-3.5 my-auto text-ink-400" />
  </div>
));
Select.displayName = 'Select';

export const Switch = ({ checked, onChange, label, description }: { checked: boolean; onChange: (value: boolean) => void; label: string; description?: string }) => (
  <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-ink-200 bg-white p-3.5 transition hover:border-ink-300">
    <span>
      <span className="block text-sm font-semibold text-ink-800">{label}</span>
      {description && <span className="block text-[13px] text-ink-500">{description}</span>}
    </span>
    <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-brand-600' : 'bg-ink-300')}>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'start-[22px]' : 'start-0.5')} />
    </span>
  </label>
);

export const Segmented = <T extends string>({ value, onChange, options, className }: { value: T; onChange: (value: T) => void; options: Array<{ value: T; label: string; count?: number }>; className?: string }) => (
  <div role="tablist" className={cx('no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-ink-100 p-1', className)}>
    {options.map((option) => (
      <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onChange(option.value)}
        className={cx('flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition', value === option.value ? 'bg-white text-brand-800 shadow-sm' : 'text-ink-600 hover:text-ink-900')}>
        {option.label}
        {option.count !== undefined && option.count > 0 && <span className="rounded-full bg-sand-400 px-1.5 text-[11px] font-bold text-ink-950">{option.count}</span>}
      </button>
    ))}
  </div>
);

export const Chip = ({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={active}
    className={cx('rounded-full border px-3.5 py-1.5 text-sm font-medium transition', active ? 'border-brand-700 bg-brand-700 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300')}>
    {children}
  </button>
);

/* ---------------- Surfaces ---------------- */
export const Card = ({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cx('rounded-2xl border border-ink-200/70 bg-white shadow-card', className)} {...rest}>{children}</div>
);

type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'muted' | 'brand' | 'sand';
const badgeTones: Record<Tone, string> = {
  ok: 'bg-ok-50 text-ok-700', warn: 'bg-sand-100 text-sand-700', bad: 'bg-bad-50 text-bad-700', info: 'bg-brand-50 text-brand-700',
  muted: 'bg-ink-100 text-ink-600', brand: 'bg-brand-700 text-white', sand: 'bg-sand-400 text-ink-950',
};
export const Badge = ({ tone = 'muted', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold', badgeTones[tone], className)}>{children}</span>
);

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cx('animate-spin text-brand-600', className)} />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cx('skeleton', className)} aria-hidden />;
export const PageLoader = ({ label = 'جاري التحميل…' }: { label?: string }) => (
  <div className="grid min-h-[40vh] place-items-center"><div className="flex flex-col items-center gap-3 text-ink-500"><Spinner className="size-8" /><span className="text-sm">{label}</span></div></div>
);

export const EmptyState = ({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center rounded-2xl border border-dashed border-ink-200 bg-white/60 px-6 py-14 text-center">
    {icon && <div className="mb-4 grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>}
    <h3 className="text-lg font-bold text-ink-900">{title}</h3>
    {text && <p className="mt-1.5 max-w-md text-sm leading-7 text-ink-500">{text}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="flex flex-col items-center rounded-2xl border border-bad-600/20 bg-bad-50 px-6 py-10 text-center">
    <TriangleAlert className="mb-3 text-bad-600" size={32} />
    <p className="max-w-md text-sm font-medium text-ink-800">{message}</p>
    {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>حاول مرة أخرى</Button>}
  </div>
);

const alertTones = {
  info: { box: 'border-brand-200 bg-brand-50 text-brand-900', icon: Info },
  warn: { box: 'border-sand-300 bg-sand-50 text-ink-900', icon: TriangleAlert },
  bad: { box: 'border-bad-600/25 bg-bad-50 text-ink-900', icon: AlertCircle },
  ok: { box: 'border-ok-600/25 bg-ok-50 text-ink-900', icon: CheckCircle2 },
};
export const Alert = ({ tone = 'info', title, children, action }: { tone?: keyof typeof alertTones; title?: string; children?: ReactNode; action?: ReactNode }) => {
  const { box, icon: Icon } = alertTones[tone];
  return (
    <div className={cx('flex items-start gap-3 rounded-2xl border p-4', box)}>
      <Icon size={20} className="mt-0.5 shrink-0" />
      <div className="flex-1 text-sm leading-7">
        {title && <p className="font-bold">{title}</p>}
        {children}
      </div>
      {action}
    </div>
  );
};

/* ---------------- Modal ---------------- */
interface ModalProps { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }
export const Modal = ({ open, onClose, title, children, footer, size = 'md' }: ModalProps) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-[1500] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink-950/55 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} tabIndex={-1} className={cx('anim-pop relative flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-pop outline-none sm:rounded-3xl', width)}>
        <div className="flex items-center justify-between gap-4 border-b border-ink-100 px-6 py-4">
          <h2 className="text-xl font-bold text-ink-900">{title}</h2>
          <IconButton label="إغلاق" onClick={onClose}><X size={20} /></IconButton>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-ink-100 px-6 py-4 safe-bottom">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};

interface ConfirmProps {
  open: boolean; onClose: () => void; onConfirm: (reason: string) => void | Promise<void>; title: string; message?: ReactNode;
  confirmLabel?: string; danger?: boolean; reasonLabel?: string; reasonRequired?: boolean; reasonMin?: number;
}
export const ConfirmDialog = ({ open, onClose, onConfirm, title, message, confirmLabel = 'تأكيد', danger, reasonLabel, reasonRequired, reasonMin = 5 }: ConfirmProps) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const reasonId = useId();
  useEffect(() => { if (open) setReason(''); }, [open]);
  const tooShort = Boolean(reasonLabel && reasonRequired && reason.trim().length < reasonMin);
  const submit = async () => {
    setBusy(true);
    try { await onConfirm(reason.trim()); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>تراجع</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={tooShort} onClick={submit}>{confirmLabel}</Button></>}>
      {message && <div className="mb-4 text-[15px] leading-7 text-ink-700">{message}</div>}
      {reasonLabel && (
        <Field label={reasonLabel} htmlFor={reasonId} required={reasonRequired} hint={reasonRequired ? `اكتب ${reasonMin} أحرف على الأقل` : undefined}>
          <Textarea id={reasonId} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className="min-h-24" />
        </Field>
      )}
    </Modal>
  );
};

/* ---------------- Misc ---------------- */
export const Stars = ({ value, size = 16, showValue, count }: { value: number; size?: number; showValue?: boolean; count?: number }) => (
  <span className="inline-flex items-center gap-1" aria-label={`التقييم ${value} من 5`}>
    <span className="inline-flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className={n <= Math.round(value) ? 'fill-sand-400 text-sand-400' : 'text-ink-300'} />
      ))}
    </span>
    {showValue && <span className="text-sm font-bold text-ink-800">{Number(value).toLocaleString('ar-EG', { maximumFractionDigits: 1 })}</span>}
    {count !== undefined && <span className="text-sm text-ink-500">({count.toLocaleString('ar-EG')})</span>}
  </span>
);

export const StarInput = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => (
  <div className="flex gap-1" role="radiogroup" aria-label="التقييم">
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} نجوم`} onClick={() => onChange(n)} className="p-0.5 transition hover:scale-110">
        <Star size={30} className={n <= value ? 'fill-sand-400 text-sand-400' : 'text-ink-300'} />
      </button>
    ))}
  </div>
);

export const Avatar = ({ name, src, size = 40, className }: { name?: string; src?: string | null; size?: number; className?: string }) => {
  const initials = (name || '؟').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('');
  return src ? (
    <img src={imageUrl(src)} alt={name || ''} width={size} height={size} loading="lazy" className={cx('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span className={cx('grid shrink-0 place-items-center rounded-full bg-brand-100 font-bold text-brand-800', className)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>
  );
};

export const Pagination = ({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) => {
  if (totalPages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center justify-center gap-2" aria-label="الصفحات">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronRight size={16} />السابق</Button>
      <span className="px-3 text-sm font-semibold text-ink-700">{page.toLocaleString('ar-EG')} / {totalPages.toLocaleString('ar-EG')}</span>
      <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>التالي<ChevronLeft size={16} /></Button>
    </nav>
  );
};

export const PageHeader = ({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: string; actions?: ReactNode; eyebrow?: string }) => (
  <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
    <div>
      {eyebrow && <p className="mb-1 text-sm font-bold text-sand-600">{eyebrow}</p>}
      <h1 className="text-[28px] font-bold leading-tight text-ink-900 sm:text-[32px]">{title}</h1>
      {subtitle && <p className="mt-1.5 max-w-2xl text-[15px] text-ink-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
  </div>
);

export const Stat = ({ label, value, icon, tone = 'brand', hint }: { label: string; value: ReactNode; icon?: ReactNode; tone?: 'brand' | 'sand' | 'ok' | 'bad'; hint?: string }) => {
  const toneClass = { brand: 'bg-brand-50 text-brand-700', sand: 'bg-sand-100 text-sand-700', ok: 'bg-ok-50 text-ok-700', bad: 'bg-bad-50 text-bad-700' }[tone];
  return (
    <Card className="flex items-center gap-4 p-5">
      {icon && <span className={cx('grid size-12 shrink-0 place-items-center rounded-2xl', toneClass)}>{icon}</span>}
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink-500">{label}</p>
        <p className="text-2xl font-bold leading-tight text-ink-900">{value}</p>
        {hint && <p className="text-xs text-ink-400">{hint}</p>}
      </div>
    </Card>
  );
};

export const Tabs = Segmented;

export const Divider = ({ label }: { label?: string }) => (
  <div className="flex items-center gap-3 text-xs font-semibold text-ink-400"><span className="h-px flex-1 bg-ink-200" />{label}<span className="h-px flex-1 bg-ink-200" /></div>
);

export const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <div><dt className="text-xs font-semibold text-ink-400">{label}</dt><dd className="mt-0.5 text-[15px] font-medium text-ink-800">{children}</dd></div>
);
