import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert, Button } from '../../components/ui';
import { authApi } from '../../services/endpoints';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

export default function VerifyEmail() {
  const { user, refresh, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => { if (cooldown <= 0) return undefined; const t = window.setTimeout(() => setCooldown((value) => value - 1), 1000); return () => window.clearTimeout(t); }, [cooldown]);
  useEffect(() => { inputs.current[0]?.focus(); }, []);

  if (!user) return <Navigate to="/login" replace />;
  if (user.email_verified) return <Navigate to={homePathFor(user.role)} replace />;

  const code = digits.join('');
  const verify = async (value = code) => {
    if (value.length !== 6) { setError('أدخل الكود المكوّن من ٦ أرقام'); return; }
    setBusy(true);
    setError(null);
    try {
      await authApi.verifyEmail(value);
      const me = await refresh();
      toast.success('تم تفعيل بريدك. أهلًا بك في حُجرة!');
      navigate(homePathFor(me?.role ?? user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'الكود غير صحيح'));
      setDigits(Array(6).fill(''));
      inputs.current[0]?.focus();
    } finally {
      setBusy(false);
    }
  };

  const change = (index: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = digit;
    setDigits(next);
    if (digit && index < 5) inputs.current[index + 1]?.focus();
    if (digit && next.every(Boolean)) void verify(next.join(''));
  };
  const keyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Backspace' && !digits[index] && index > 0) inputs.current[index - 1]?.focus(); };
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) { event.preventDefault(); setDigits(pasted.split('')); void verify(pasted); }
  };
  const resend = async () => {
    try { await authApi.resendVerification(); toast.success('أرسلنا كودًا جديدًا إلى بريدك'); setCooldown(60); } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <AuthLayout title="فعّل بريدك الإلكتروني" subtitle={`أرسلنا كودًا من ٦ أرقام إلى ${user.email}. أدخله هنا لتفعيل حسابك.`}
      footer={<button type="button" onClick={() => { signOut(); navigate('/login'); }} className="font-semibold text-ink-500 hover:text-ink-800">استخدام حساب آخر</button>}>
      <div className="mb-6 grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-700"><MailCheck size={32} /></div>
      {error && <div className="mb-4"><Alert tone="bad">{error}</Alert></div>}
      <div className="flex justify-center gap-2.5" dir="ltr">
        {digits.map((digit, index) => (
          <input key={index} ref={(element) => { inputs.current[index] = element; }} value={digit} onChange={(event) => change(index, event.target.value)} onKeyDown={(event) => keyDown(index, event)} onPaste={paste}
            inputMode="numeric" autoComplete={index === 0 ? 'one-time-code' : 'off'} maxLength={1} aria-label={`الرقم ${index + 1}`}
            className={cx('size-14 rounded-2xl border-2 bg-white text-center font-display text-2xl font-bold text-ink-900 transition focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-500/15', digit ? 'border-brand-400' : 'border-ink-200')} />
        ))}
      </div>
      <Button full size="lg" className="mt-7" loading={busy} disabled={code.length !== 6} onClick={() => verify()}>تفعيل الحساب</Button>
      <p className="mt-5 text-center text-sm text-ink-500">لم يصلك الكود؟{' '}
        <button type="button" disabled={cooldown > 0} onClick={resend} className="font-bold text-brand-700 hover:underline disabled:text-ink-400 disabled:no-underline">{cooldown > 0 ? `أعد الإرسال بعد ${cooldown.toLocaleString('ar-EG')} ث` : 'أعد الإرسال'}</button>
      </p>
      <p className="mt-2 text-center text-xs text-ink-400">تفقد مجلد الرسائل غير المرغوبة. <Link to="/support" className="underline">تحتاج مساعدة؟</Link></p>
    </AuthLayout>
  );
}
