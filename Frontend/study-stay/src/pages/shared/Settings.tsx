import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, Camera, KeyRound, LogOut, Mail, ShieldCheck, Trash2, UserRound, UserX } from 'lucide-react';
import { authApi, chatApi, profileApi } from '../../services/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useUniversities } from '../../context/UniversitiesContext';
import { Alert, Avatar, Badge, Button, Card, ConfirmDialog, Field, Input, PageHeader, Segmented, Select, Switch, Textarea } from '../../components/ui';
import { PasswordInput, PasswordStrength, passwordValid } from '../../components/common/PasswordInput';
import { errorMessage, fieldErrors } from '../../lib/errors';
import { dateAr } from '../../lib/format';

type Tab = 'profile' | 'security' | 'verification' | 'blocked' | 'danger';

export default function Settings() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('profile');
  if (!user) return null;
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: 'profile', label: 'الملف الشخصي' }, { value: 'security', label: 'الأمان' },
    ...(user.role === 'owner' ? [{ value: 'verification' as Tab, label: 'التوثيق' }] : []),
    { value: 'blocked', label: 'المحظورون' }, ...(user.role !== 'admin' ? [{ value: 'danger' as Tab, label: 'حذف الحساب' }] : []),
  ];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="الإعدادات" subtitle="أدر بياناتك وأمان حسابك وتفضيلاتك." />
      <Segmented value={tab} onChange={setTab} options={tabs} className="mb-6" />
      {tab === 'profile' && <ProfileTab />}{tab === 'security' && <SecurityTab />}{tab === 'verification' && <VerificationTab />}{tab === 'blocked' && <BlockedTab />}{tab === 'danger' && <DangerTab />}
    </div>
  );
}

const ProfileTab = () => {
  const { user, setUser, refresh } = useAuth();
  const universities = useUniversities();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ name: '', phone: '', university_id: '', gender: '', bio: '', email_notifications: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { if (user) setForm({ name: user.name, phone: user.phone ?? '', university_id: user.university_id ? String(user.university_id) : '', gender: user.gender ?? '', bio: user.bio ?? '', email_notifications: user.email_notifications ?? true }); }, [user]);
  if (!user) return null;
  const set = (key: keyof typeof form, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسمك';
    if (form.phone.replace(/\D/g, '').length < 7) next.phone = 'اكتب رقم هاتف صحيحًا';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const updated = await profileApi.update({ name: form.name.trim(), phone: form.phone.trim(), university_id: user.role === 'student' && form.university_id ? Number(form.university_id) : null, gender: form.gender || null, bio: form.bio.trim() || null, email_notifications: form.email_notifications });
      setUser({ ...user, ...updated });
      await refresh();
      toast.success('تم حفظ بياناتك');
    } catch (error) { setErrors(fieldErrors(error)); toast.error(errorMessage(error)); } finally { setBusy(false); }
  };
  const upload = async (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error('حجم الصورة يجب ألا يتجاوز ٥ ميجابايت'); return; }
    setUploading(true);
    try { const updated = await profileApi.uploadImage(file); setUser({ ...user, ...updated }); toast.success('تم تحديث صورتك'); } catch (error) { toast.error(errorMessage(error)); } finally { setUploading(false); }
  };

  return (
    <form onSubmit={save} className="space-y-5" noValidate>
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <div className="relative"><Avatar name={user.name} src={user.profile_image} size={84} /><button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="absolute -bottom-1 -end-1 grid size-9 place-items-center rounded-full bg-brand-700 text-white shadow ring-2 ring-white hover:bg-brand-800" aria-label="تغيير الصورة"><Camera size={16} /></button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }} /></div>
        <div><p className="flex items-center gap-2 text-lg font-bold text-ink-900">{user.name}{user.verification_status === 'verified' && <BadgeCheck className="text-brand-600" size={19} />}</p><p className="text-sm text-ink-500" dir="ltr">{user.email}</p><div className="mt-2 flex gap-2"><Badge tone={user.email_verified ? 'ok' : 'warn'}>{user.email_verified ? 'البريد مفعّل' : 'البريد غير مفعّل'}</Badge><Badge tone="muted">{user.role === 'owner' ? 'مالك' : user.role === 'admin' ? 'إدارة' : 'طالب'}</Badge></div></div>
      </Card>
      <Card className="space-y-4 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الاسم" required error={errors.name}><Input value={form.name} invalid={Boolean(errors.name)} onChange={(event) => set('name', event.target.value)} /></Field>
          <Field label="رقم الهاتف" required error={errors.phone} hint={user.role === 'owner' ? 'يظهر للطلاب الموثقين فقط' : undefined}><Input type="tel" dir="ltr" className="text-start" value={form.phone} invalid={Boolean(errors.phone)} onChange={(event) => set('phone', event.target.value)} /></Field>
          {user.role === 'student' && <Field label="الجامعة"><Select value={form.university_id} onChange={(event) => set('university_id', event.target.value)}><option value="">غير محددة</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>}
          <Field label="النوع" hint="مطلوب لطلب السكن المخصص لذكور أو إناث"><Select value={form.gender} onChange={(event) => set('gender', event.target.value)}><option value="">أفضّل عدم الذكر</option><option value="male">ذكر</option><option value="female">أنثى</option></Select></Field>
        </div>
        <Field label="نبذة عنك" error={errors.bio} hint="تظهر في ملفك العام وتساعد الآخرين على التعرف عليك."><Textarea value={form.bio} maxLength={1000} onChange={(event) => set('bio', event.target.value)} /></Field>
        <Switch checked={form.email_notifications} onChange={(value) => set('email_notifications', value)} label="إشعارات البريد الإلكتروني" description="نراسلك بالأحداث المهمة فقط كطلبات الإيجار وقرارات المراجعة." />
        <div className="flex justify-end"><Button type="submit" loading={busy}>حفظ التغييرات</Button></div>
      </Card>
    </form>
  );
};

const SecurityTab = () => {
  const { user, signIn, signOut, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);
  const [mail, setMail] = useState({ email: '', password: '', code: '' });
  const [mailStep, setMailStep] = useState<'form' | 'code'>('form');
  const [mailError, setMailError] = useState<string | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  if (!user) return null;

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPwError(null);
    if (!passwordValid(pw.next)) { setPwError('كلمة المرور الجديدة لا تستوفي الشروط'); return; }
    setPwBusy(true);
    try { const result = await authApi.changePassword({ current_password: user.has_password ? pw.current : undefined, new_password: pw.next }); await signIn(result.token); toast.success('تم تغيير كلمة المرور وتسجيل الخروج من باقي الأجهزة'); setPw({ current: '', next: '' }); } catch (error) { setPwError(errorMessage(error)); } finally { setPwBusy(false); }
  };
  const requestMail = async (event: FormEvent) => {
    event.preventDefault();
    setMailError(null); setMailBusy(true);
    try { await authApi.requestEmailChange({ new_email: mail.email.trim(), password: mail.password }); setMailStep('code'); toast.info('أرسلنا كودًا إلى بريدك الجديد'); } catch (error) { setMailError(errorMessage(error)); } finally { setMailBusy(false); }
  };
  const confirmMail = async (event: FormEvent) => {
    event.preventDefault();
    setMailError(null); setMailBusy(true);
    try { const result = await authApi.confirmEmailChange(mail.code); await signIn(result.token, result.user); await refresh(); toast.success('تم تغيير بريدك الإلكتروني'); setMail({ email: '', password: '', code: '' }); setMailStep('form'); } catch (error) { setMailError(errorMessage(error)); } finally { setMailBusy(false); }
  };
  const logoutAll = async () => { try { await authApi.logoutAll(); signOut(); navigate('/login'); } catch (error) { toast.error(errorMessage(error)); } };

  return (
    <div className="space-y-5">
      {user.role !== 'admin' && (
        <Card className="p-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-bold text-ink-900"><KeyRound size={20} className="text-brand-600" />{user.has_password ? 'تغيير كلمة المرور' : 'إضافة كلمة مرور'}</h2>
          {!user.has_password && <p className="mb-3 text-sm text-ink-500">حسابك مرتبط بـ Google. يمكنك إضافة كلمة مرور للدخول بالبريد أيضًا.</p>}
          <form onSubmit={changePassword} className="mt-4 space-y-4" noValidate>
            {pwError && <Alert tone="bad">{pwError}</Alert>}
            {user.has_password && <Field label="كلمة المرور الحالية"><PasswordInput autoComplete="current-password" value={pw.current} onChange={(event) => setPw((c) => ({ ...c, current: event.target.value }))} /></Field>}
            <Field label="كلمة المرور الجديدة"><PasswordInput autoComplete="new-password" value={pw.next} onChange={(event) => setPw((c) => ({ ...c, next: event.target.value }))} /><PasswordStrength value={pw.next} /></Field>
            <Button type="submit" loading={pwBusy}>حفظ كلمة المرور</Button>
          </form>
        </Card>
      )}
      {user.role !== 'admin' && !user.google_linked && (
        <Card className="p-6">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-ink-900"><Mail size={20} className="text-brand-600" />تغيير البريد الإلكتروني</h2>
          <p className="mb-4 text-sm text-ink-500">بريدك الحالي: <span dir="ltr" className="font-semibold text-ink-700">{user.email}</span></p>
          {mailError && <div className="mb-4"><Alert tone="bad">{mailError}</Alert></div>}
          {mailStep === 'form' ? (
            <form onSubmit={requestMail} className="space-y-4" noValidate>
              <Field label="البريد الجديد"><Input type="email" dir="ltr" className="text-start" value={mail.email} onChange={(event) => setMail((c) => ({ ...c, email: event.target.value }))} /></Field>
              <Field label="كلمة المرور للتأكيد"><PasswordInput autoComplete="current-password" value={mail.password} onChange={(event) => setMail((c) => ({ ...c, password: event.target.value }))} /></Field>
              <Button type="submit" loading={mailBusy}>إرسال كود التأكيد</Button>
            </form>
          ) : (
            <form onSubmit={confirmMail} className="space-y-4" noValidate>
              <Field label={`الكود المرسل إلى ${mail.email}`}><Input inputMode="numeric" maxLength={6} dir="ltr" className="text-center font-display text-xl tracking-[0.5em]" value={mail.code} onChange={(event) => setMail((c) => ({ ...c, code: event.target.value.replace(/\D/g, '') }))} /></Field>
              <div className="flex gap-2"><Button type="submit" loading={mailBusy} disabled={mail.code.length !== 6}>تأكيد التغيير</Button><Button type="button" variant="ghost" onClick={() => setMailStep('form')}>رجوع</Button></div>
            </form>
          )}
        </Card>
      )}
      <Card className="p-6">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-bold text-ink-900"><ShieldCheck size={20} className="text-brand-600" />الجلسات</h2>
        <p className="mb-4 text-sm text-ink-500">تنتهي الجلسة تلقائيًا بعد ٧ أيام. إذا شككت في دخول شخص آخر لحسابك فاخرج من كل الأجهزة.</p>
        <Button variant="secondary" onClick={() => setLogoutAllOpen(true)}><LogOut size={17} />تسجيل الخروج من كل الأجهزة</Button>
      </Card>
      <ConfirmDialog open={logoutAllOpen} onClose={() => setLogoutAllOpen(false)} onConfirm={logoutAll} title="تسجيل الخروج من كل الأجهزة" message="سيُطلب منك تسجيل الدخول مجددًا على هذا الجهاز وغيره." confirmLabel="تسجيل الخروج" />
    </div>
  );
};

const VerificationTab = () => {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const submit = async () => {
    setBusy(true);
    try { await authApi.requestVerification(note.trim()); toast.success('تم إرسال طلب التوثيق'); await refresh(); } catch (error) { toast.error(errorMessage(error)); } finally { setBusy(false); }
  };
  return (
    <Card className="p-6">
      <h2 className="mb-2 flex items-center gap-2 text-lg font-bold text-ink-900"><BadgeCheck size={21} className="text-brand-600" />توثيق حساب المالك</h2>
      <p className="mb-5 leading-8 text-ink-600">تظهر شارة «مالك موثّق» بجانب اسمك وعلى كل إعلاناتك بعد أن يتحقق فريقنا من بياناتك، وهذا يزيد ثقة الطلاب ويرفع فرص الحجز.</p>
      {user.verification_status === 'verified' ? <Alert tone="ok" title="حسابك موثّق">تظهر الشارة على إعلاناتك.</Alert>
        : user.verification_requested_at ? <Alert tone="info" title="طلبك قيد المراجعة">أرسلته في {dateAr(user.verification_requested_at)}. سنتواصل معك على هاتفك إن احتجنا لمعلومات إضافية.</Alert>
        : (<div className="space-y-4">
          {user.verification_status === 'rejected' && <Alert tone="bad" title="لم يُقبل طلبك السابق">{user.verification_note ?? 'يمكنك إرسال طلب جديد بمعلومات أوضح.'}</Alert>}
          <Field label="عرّف بنفسك وبعقاراتك" hint="مثال: أملك ثلاث شقق في الدقي وأديرها منذ سنتين، وعنوانها كذا…" required><Textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} /></Field>
          <Button loading={busy} disabled={note.trim().length < 10} onClick={submit}>إرسال طلب التوثيق</Button>
        </div>)}
    </Card>
  );
};

const BlockedTab = () => {
  const toast = useToast();
  const [items, setItems] = useState<Array<{ id: number; name: string }> | null>(null);
  useEffect(() => { chatApi.blocked().then(setItems).catch(() => setItems([])); }, []);
  const unblock = async (id: number) => { try { await chatApi.unblock(id); setItems((current) => current?.filter((item) => item.id !== id) ?? null); toast.success('تم إلغاء الحظر'); } catch (error) { toast.error(errorMessage(error)); } };
  return (
    <Card className="p-6">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-ink-900"><UserX size={20} className="text-brand-600" />المستخدمون المحظورون</h2>
      {items === null ? <p className="text-ink-500">جاري التحميل…</p> : items.length === 0 ? <p className="text-ink-500">لم تحظر أحدًا. يمكنك حظر مستخدم من قائمة المحادثة.</p> : (
        <ul className="divide-y divide-ink-100">{items.map((item) => <li key={item.id} className="flex items-center justify-between py-3"><span className="flex items-center gap-3 font-semibold text-ink-800"><UserRound size={18} className="text-ink-400" />{item.name}</span><Button size="sm" variant="secondary" onClick={() => unblock(item.id)}>إلغاء الحظر</Button></li>)}</ul>
      )}
    </Card>
  );
};

const DangerTab = () => {
  const { user, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const remove = async () => {
    setBusy(true); setError(null);
    try { await authApi.deleteAccount({ confirmation, password: user.has_password ? password : undefined }); signOut(); toast.success('تم حذف حسابك'); navigate('/'); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Card className="border-bad-600/25 p-6">
      <h2 className="mb-2 flex items-center gap-2 text-lg font-bold text-bad-700"><Trash2 size={20} />حذف الحساب</h2>
      <p className="mb-4 leading-8 text-ink-600">عند الحذف تُمسح بياناتك الشخصية ومنشوراتك ومفضلتك، ويظهر اسمك في السجلات المرتبطة بالآخرين (كالإيجارات والمحادثات) باسم «مستخدم محذوف». لا يمكن التراجع، ولا يمكن الحذف أثناء وجود إيجار ساري أو معلق.</p>
      <Button variant="danger" onClick={() => setOpen(true)}>حذف حسابي نهائيًا</Button>
      {open && (
        <div className="mt-5 space-y-4 rounded-2xl bg-bad-50 p-5">
          {error && <Alert tone="bad">{error}</Alert>}
          <Field label="اكتب «حذف حسابي» للتأكيد"><Input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></Field>
          {user.has_password && <Field label="كلمة المرور"><PasswordInput value={password} onChange={(event) => setPassword(event.target.value)} /></Field>}
          <div className="flex gap-2"><Button variant="danger" loading={busy} disabled={confirmation.trim() !== 'حذف حسابي'} onClick={remove}>تأكيد الحذف</Button><Button variant="ghost" onClick={() => setOpen(false)}>تراجع</Button></div>
        </div>
      )}
    </Card>
  );
};
