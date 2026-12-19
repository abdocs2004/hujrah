import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert, Button, Divider, Field, Input } from '../../components/ui';
import { PasswordInput } from '../../components/common/PasswordInput';
import { GOOGLE_ENABLED, GoogleAuthButton } from '../../components/common/GoogleAuthButton';
import { authApi } from '../../services/endpoints';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../lib/errors';
import type { User } from '../../types';

export default function Login() {
  const { signIn, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice] = useState(() => { const value = sessionStorage.getItem('auth_notice'); sessionStorage.removeItem('auth_notice'); return value; });

  const next = params.get('next');
  const destination = (u: User) => (u.email_verified === false ? '/verify-email' : next && next.startsWith('/') && !next.startsWith('//') ? next : homePathFor(u.role));
  useEffect(() => { if (user) navigate(destination(user), { replace: true }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [user]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) { setError('أدخل البريد الإلكتروني وكلمة المرور'); return; }
    setBusy(true);
    try {
      const result = await authApi.login(email.trim(), password);
      await signIn(result.token, result.user);
      navigate(destination(result.user), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'تعذر تسجيل الدخول'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="أهلًا بعودتك" subtitle="سجّل الدخول لمتابعة بحثك أو إدارة عقاراتك."
      footer={<>ليس لديك حساب؟ <Link to="/register" className="font-bold text-brand-700 hover:underline">أنشئ حسابًا مجانيًا</Link></>}>
      {notice && <div className="mb-5"><Alert tone="warn">{notice}</Alert></div>}
      <GoogleAuthButton onDone={(u) => navigate(destination(u), { replace: true })} />
      {GOOGLE_ENABLED && <div className="my-6"><Divider label="أو بالبريد الإلكتروني" /></div>}
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Alert tone="bad">{error}</Alert>}
        <Field label="البريد الإلكتروني" htmlFor="email"><Input id="email" type="email" inputMode="email" autoComplete="email" dir="ltr" className="text-start" startIcon={<Mail size={18} />} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" /></Field>
        <Field label="كلمة المرور" htmlFor="password"><PasswordInput id="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
        <div className="text-end"><Link to="/forgot-password" className="text-sm font-semibold text-brand-700 hover:underline">نسيت كلمة المرور؟</Link></div>
        <Button type="submit" full size="lg" loading={busy}>تسجيل الدخول</Button>
      </form>
    </AuthLayout>
  );
}
