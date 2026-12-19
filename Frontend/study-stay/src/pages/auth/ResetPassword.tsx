import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert, Button, Field, Input } from '../../components/ui';
import { PasswordInput, PasswordStrength, passwordValid } from '../../components/common/PasswordInput';
import { authApi } from '../../services/endpoints';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError('الكود مكوّن من ٦ أرقام'); return; }
    if (!passwordValid(password)) { setError('كلمة المرور لا تستوفي الشروط'); return; }
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword({ email: email.trim(), code, new_password: password });
      toast.success('تم تغيير كلمة المرور. سجّل الدخول بها الآن');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthLayout title="كلمة مرور جديدة" subtitle="أدخل الكود الذي وصلك على بريدك ثم اختر كلمة مرور جديدة."
      footer={<Link to="/forgot-password" className="font-bold text-brand-700 hover:underline">لم يصلك الكود؟ أعد الإرسال</Link>}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Alert tone="bad">{error}</Alert>}
        <Field label="البريد الإلكتروني" htmlFor="email"><Input id="email" type="email" dir="ltr" className="text-start" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        <Field label="كود التحقق" htmlFor="code"><Input id="code" inputMode="numeric" maxLength={6} dir="ltr" className="text-center font-display text-xl tracking-[0.5em]" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} /></Field>
        <Field label="كلمة المرور الجديدة" htmlFor="password"><PasswordInput id="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /><PasswordStrength value={password} /></Field>
        <Button type="submit" full size="lg" loading={busy}>حفظ كلمة المرور</Button>
      </form>
    </AuthLayout>
  );
}
