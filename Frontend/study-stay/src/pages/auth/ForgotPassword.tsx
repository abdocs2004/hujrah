import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert, Button, Field, Input } from '../../components/ui';
import { authApi } from '../../services/endpoints';
import { errorMessage } from '../../lib/errors';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError('اكتب بريدًا إلكترونيًا صحيحًا'); return; }
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword(email.trim());
      navigate(`/reset-password?email=${encodeURIComponent(email.trim())}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthLayout title="نسيت كلمة المرور؟" subtitle="اكتب بريدك الإلكتروني وسنرسل لك كودًا لإنشاء كلمة مرور جديدة."
      footer={<Link to="/login" className="font-bold text-brand-700 hover:underline">العودة لتسجيل الدخول</Link>}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Alert tone="bad">{error}</Alert>}
        <Field label="البريد الإلكتروني" htmlFor="email"><Input id="email" type="email" dir="ltr" className="text-start" startIcon={<Mail size={18} />} value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        <Button type="submit" full size="lg" loading={busy}>إرسال الكود</Button>
      </form>
    </AuthLayout>
  );
}
