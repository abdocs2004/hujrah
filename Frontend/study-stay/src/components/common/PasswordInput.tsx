import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '../ui';
import { cx } from '../../lib/cx';

export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>((props, ref) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={show ? 'text' : 'password'} dir="ltr" className="pe-11 text-start" {...props} />
      <button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} className="absolute inset-y-0 end-3 grid place-items-center text-ink-400 hover:text-ink-700">
        {show ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

export const passwordChecks = (value: string) => [
  { ok: value.length >= 8, label: '٨ أحرف على الأقل' },
  { ok: /[A-Za-z\u0600-\u06FF]/.test(value), label: 'حروف' },
  { ok: /\d/.test(value), label: 'أرقام' },
];
export const passwordValid = (value: string) => passwordChecks(value).every((check) => check.ok);

export const PasswordStrength = ({ value }: { value: string }) => {
  if (!value) return null;
  return (
    <ul className="mt-1 flex flex-wrap gap-2" aria-label="متطلبات كلمة المرور">
      {passwordChecks(value).map((check) => (
        <li key={check.label} className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', check.ok ? 'bg-ok-50 text-ok-700' : 'bg-ink-100 text-ink-500')}>{check.ok ? '✓ ' : ''}{check.label}</li>
      ))}
    </ul>
  );
};
