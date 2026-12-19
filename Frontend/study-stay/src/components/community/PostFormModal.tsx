import { useEffect, useState } from 'react';
import { DoorOpen, Search } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Switch, Textarea } from '../ui';
import { postsApi } from '../../services/endpoints';
import { useUniversities } from '../../context/UniversitiesContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage, fieldErrors } from '../../lib/errors';
import { cx } from '../../lib/cx';
import type { Post } from '../../types';

interface Props { open: boolean; onClose: () => void; onSaved: () => void; post?: Post | null }

const blank = { post_type: 'need_room' as 'need_room' | 'have_room', university_id: '', city: '', preferred_area: '', budget: '', group_size: '1', spots_available: '1', rooms: '1', bathrooms: '1', gender_preference: 'any', description: '', show_phone: false };

export const PostFormModal = ({ open, onClose, onSaved, post }: Props) => {
  const universities = useUniversities();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (post) {
      setForm({ post_type: post.post_type, university_id: String(post.university_id ?? ''), city: post.city, preferred_area: post.preferred_area ?? '', budget: String(Number(post.budget)), group_size: String(post.group_size ?? 1), spots_available: String(post.spots_available ?? 1), rooms: String(post.rooms), bathrooms: String(post.bathrooms), gender_preference: post.gender_preference, description: post.description, show_phone: Boolean(post.show_phone) });
    } else {
      setForm({ ...blank, university_id: user?.university_id ? String(user.university_id) : '' });
    }
  }, [open, post, user?.university_id]);

  const set = <K extends keyof typeof blank>(key: K, value: (typeof blank)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const isHave = form.post_type === 'have_room';

  const submit = async () => {
    const next: Record<string, string> = {};
    if (!form.university_id) next.university_id = 'اختر جامعتك';
    if (form.city.trim().length < 2) next.city = 'اكتب المدينة';
    if (!(Number(form.budget) > 0)) next.budget = isHave ? 'حدّد حصة الفرد من الإيجار' : 'حدّد ميزانيتك';
    if (form.description.trim().length < 10) next.description = 'اكتب وصفًا لا يقل عن ١٠ أحرف';
    setErrors(next);
    if (Object.keys(next).length) return;
    const payload = {
      post_type: form.post_type, university_id: Number(form.university_id), city: form.city.trim(), preferred_area: form.preferred_area.trim() || undefined,
      budget: Number(form.budget), rooms: Number(form.rooms) || 1, bathrooms: Number(form.bathrooms) || 1, description: form.description.trim(),
      gender_preference: form.gender_preference, show_phone: form.show_phone,
      ...(isHave ? { spots_available: Number(form.spots_available) || 1 } : { group_size: Number(form.group_size) || 1 }),
    };
    setBusy(true);
    try {
      if (post) await postsApi.update(post.id, payload); else await postsApi.create(payload);
      toast.success(post ? 'تم تحديث منشورك' : 'تم نشر طلبك في المجتمع');
      onSaved();
      onClose();
    } catch (error) {
      setErrors(fieldErrors(error));
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={post ? 'تعديل المنشور' : 'نشر طلب في المجتمع'} size="lg" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={submit}>{post ? 'حفظ التعديلات' : 'نشر الآن'}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="نوع المنشور">
          {([['need_room', 'أبحث عن سكن', 'أنا أو مجموعة أصدقاء نبحث عن شقة أو سرير', Search], ['have_room', 'عندي سكن وأريد زملاء', 'استأجرت شقة وأبحث عمّن يشاركني', DoorOpen]] as const).map(([value, title, hint, Icon]) => (
            <button key={value} type="button" role="radio" aria-checked={form.post_type === value} disabled={Boolean(post)} onClick={() => set('post_type', value)}
              className={cx('flex items-start gap-3 rounded-2xl border-2 p-4 text-start transition disabled:opacity-70', form.post_type === value ? 'border-brand-600 bg-brand-50' : 'border-ink-200 hover:border-ink-300')}>
              <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', form.post_type === value ? 'bg-brand-700 text-white' : 'bg-ink-100 text-ink-500')}><Icon size={20} /></span>
              <span><span className="block font-bold text-ink-900">{title}</span><span className="text-[13px] text-ink-500">{hint}</span></span>
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الجامعة" required error={errors.university_id}><Select value={form.university_id} invalid={Boolean(errors.university_id)} onChange={(event) => set('university_id', event.target.value)}><option value="">اختر الجامعة</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field label="المدينة" required error={errors.city}><Input value={form.city} invalid={Boolean(errors.city)} onChange={(event) => set('city', event.target.value)} placeholder="مثال: الجيزة" /></Field>
          <Field label="الحي أو المنطقة المفضلة"><Input value={form.preferred_area} onChange={(event) => set('preferred_area', event.target.value)} placeholder="مثال: الدقي، المعادي…" /></Field>
          <Field label={isHave ? 'حصة الفرد الشهرية (ج.م)' : 'ميزانية الفرد الشهرية (ج.م)'} required error={errors.budget}><Input type="number" inputMode="numeric" min={0} value={form.budget} invalid={Boolean(errors.budget)} onChange={(event) => set('budget', event.target.value)} /></Field>
          {isHave ? (
            <Field label="عدد الأماكن المتاحة" required error={errors.spots_available}><Input type="number" min={1} max={50} value={form.spots_available} onChange={(event) => set('spots_available', event.target.value)} /></Field>
          ) : (
            <Field label="عدد أفراد مجموعتك" hint="اكتب ١ إن كنت تبحث وحدك" error={errors.group_size}><Input type="number" min={1} max={20} value={form.group_size} onChange={(event) => set('group_size', event.target.value)} /></Field>
          )}
          <Field label="مناسب لـ"><Select value={form.gender_preference} onChange={(event) => set('gender_preference', event.target.value)}><option value="any">الجميع</option><option value="male">ذكور فقط</option><option value="female">إناث فقط</option></Select></Field>
          <Field label={isHave ? 'عدد الغرف في الشقة' : 'عدد الغرف المطلوبة'}><Input type="number" min={1} max={20} value={form.rooms} onChange={(event) => set('rooms', event.target.value)} /></Field>
          <Field label="عدد الحمامات"><Input type="number" min={1} max={10} value={form.bathrooms} onChange={(event) => set('bathrooms', event.target.value)} /></Field>
        </div>
        <Field label="التفاصيل" required error={errors.description} hint={isHave ? 'اذكر موقع الشقة وشروطها وعدد المقيمين وطبيعتهم.' : 'اذكر ما تبحث عنه وموعد بدء السكن وأي شروط تهمك.'}><Textarea value={form.description} invalid={Boolean(errors.description)} maxLength={3000} onChange={(event) => set('description', event.target.value)} /></Field>
        <Switch checked={form.show_phone} onChange={(value) => set('show_phone', value)} label="إظهار رقم هاتفي في هذا المنشور" description="يظهر فقط للمستخدمين الذين فعّلوا بريدهم. الأفضل أن يتواصلوا معك عبر الرسائل." />
      </div>
    </Modal>
  );
};
