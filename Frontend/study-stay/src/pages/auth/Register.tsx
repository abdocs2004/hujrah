import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, GraduationCap, Mail, Phone, User as UserIcon } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert, Button, Divider, Field, Input, Select } from '../../components/ui';
import { PasswordInput, PasswordStrength, passwordValid } from '../../components/common/PasswordInput';
import { GOOGLE_ENABLED, GoogleAuthButton } from '../../components/common/GoogleAuthButton';
import { authApi } from '../../services/endpoints';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { useUniversities } from '../../context/UniversitiesContext';
import { errorMessage, fieldErrors } from '../../lib/errors';
import { cx } from '../../lib/cx';

type RoleChoice = 'student' | 'owner';

export default function Register() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const universities = useUniversities();
  const [params] = useSearchParams();
  const [role, setRole] = useState<RoleChoice>(params.get('role') === 'owner' ? 'owner' : 'student');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', university_id: '', gender: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const validate = () => {
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسمك الكامل';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'اكتب بريدًا إلكترونيًا صحيحًا';
    if (form.phone.replace(/\D/g, '').length < 10) next.phone = 'اكتب رقم هاتف صحيحًا';
    if (!passwordValid(form.password)) next.password = 'كلمة المرور لا تستوفي الشروط';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const result = await authApi.register({
        name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password, role,
        university_id: role === 'student' && form.university_id ? Number(form.university_id) : undefined,
        gender: form.gender || undefined,
      });
      await signIn(result.token, result.user);
      navigate('/verify-email', { replace: true });
    } catch (error) {
      setErrors(fieldErrors(error));
      setServerError(errorMessage(error, 'تعذر إنشاء الحساب'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="أنشئ حسابك المجاني" subtitle="دقيقة واحدة وتبدأ. لا نشترط بريدًا جامعيًا، يكفي بريد حقيقي أو حساب Google."
      footer={<>لديك حساب بالفعل؟ <Link to="/login" className="font-bold text-brand-700 hover:underline">سجّل الدخول</Link></>}>
      <div className="mb-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="نوع الحساب">
        {([['student', 'طالب', 'أبحث عن سكن', GraduationCap], ['owner', 'مالك', 'أعرض عقارًا', Building2]] as const).map(([value, title, hint, Icon]) => (
          <button key={value} type="button" role="radio" aria-checked={role === value} onClick={() => setRole(value)}
            className={cx('flex items-center gap-3 rounded-2xl border-2 p-4 text-start transition', role === value ? 'border-brand-600 bg-brand-50' : 'border-ink-200 bg-white hover:border-ink-300')}>
            <span className={cx('grid size-11 place-items-center rounded-xl', role === value ? 'bg-brand-700 text-white' : 'bg-ink-100 text-ink-500')}><Icon size={22} /></span>
            <span><span className="block font-bold text-ink-900">{title}</span><span className="text-xs text-ink-500">{hint}</span></span>
          </button>
        ))}
      </div>
      <GoogleAuthButton roleHint={role} onDone={(u) => navigate(u.email_verified === false ? '/verify-email' : homePathFor(u.role), { replace: true })} />
      {GOOGLE_ENABLED && <div className="my-6"><Divider label="أو أنشئ حسابًا بالبريد" /></div>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        {serverError && <Alert tone="bad">{serverError}</Alert>}
        <Field label="الاسم الكامل" htmlFor="name" error={errors.name}><Input id="name" autoComplete="name" invalid={Boolean(errors.name)} startIcon={<UserIcon size={18} />} value={form.name} onChange={(event) => set('name')(event.target.value)} /></Field>
        <Field label="البريد الإلكتروني" htmlFor="email" error={errors.email} hint="سنرسل إليه كود التفعيل">
          <Input id="email" type="email" inputMode="email" autoComplete="email" dir="ltr" className="text-start" invalid={Boolean(errors.email)} startIcon={<Mail size={18} />} value={form.email} onChange={(event) => set('email')(event.target.value)} placeholder="name@example.com" /></Field>
        <Field label="رقم الهاتف" htmlFor="phone" error={errors.phone} hint={role === 'student' ? 'لن يظهر لأحد إلا إذا اخترت ذلك' : 'يظهر للطلاب الموثقين فقط'}>
          <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" className="text-start" invalid={Boolean(errors.phone)} startIcon={<Phone size={18} />} value={form.phone} onChange={(event) => set('phone')(event.target.value)} placeholder="01XXXXXXXXX" /></Field>
        {role === 'student' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="جامعتك (اختياري)" htmlFor="uni"><Select id="uni" value={form.university_id} onChange={(event) => set('university_id')(event.target.value)}><option value="">اختر الجامعة</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            <Field label="النوع (اختياري)" htmlFor="gender" hint="يساعد في مطابقة السكن المخصص"><Select id="gender" value={form.gender} onChange={(event) => set('gender')(event.target.value)}><option value="">أفضّل عدم الذكر</option><option value="male">ذكر</option><option value="female">أنثى</option></Select></Field>
          </div>
        )}
        <Field label="كلمة المرور" htmlFor="password" error={errors.password}>
          <PasswordInput id="password" autoComplete="new-password" invalid={Boolean(errors.password)} value={form.password} onChange={(event) => set('password')(event.target.value)} />
          <PasswordStrength value={form.password} />
        </Field>
        <p className="text-xs leading-6 text-ink-500">بإنشاء الحساب فأنت توافق على <Link to="/terms" className="font-semibold text-brand-700 underline">الشروط</Link> و<Link to="/privacy" className="font-semibold text-brand-700 underline">سياسة الخصوصية</Link>.</p>
        <Button type="submit" full size="lg" loading={busy}>إنشاء الحساب</Button>
      </form>
    </AuthLayout>
  );
}
