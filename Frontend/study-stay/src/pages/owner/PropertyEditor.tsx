import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, BedDouble, Check, DoorOpen, ImagePlus, Sofa, Star, Trash2, UploadCloud } from 'lucide-react';
import { propertiesApi, type PropertyImage } from '../../services/endpoints';
import type { Property } from '../../types';
import { useUniversities } from '../../context/UniversitiesContext';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Alert, Button, Card, ErrorState, Field, Input, PageLoader, Textarea } from '../../components/ui';
import { LocationPicker } from '../../components/map/LocationPicker';
import { PropertyCard } from '../../components/property/PropertyCard';
import { FEATURES, GENDER_POLICIES, MAX_DISTANCE_KM, MAX_IMAGES, MIN_IMAGES, RENTAL_TYPES, type RentalType } from '../../lib/constants';
import { distancesFrom } from '../../lib/geo';
import { errorMessage, fieldErrors } from '../../lib/errors';
import { imageUrl } from '../../lib/imageUrl';
import { num } from '../../lib/format';
import { cx } from '../../lib/cx';

interface FormState {
  title: string; description: string; city: string; address: string; latitude: number | null; longitude: number | null;
  rent: string; rooms: string; bathrooms: string; halls: string; size: string; rental_type: RentalType; total_units: string;
  gender_policy: 'any' | 'male' | 'female'; features: string[];
}
const blank: FormState = { title: '', description: '', city: '', address: '', latitude: null, longitude: null, rent: '', rooms: '2', bathrooms: '1', halls: '1', size: '', rental_type: 'whole', total_units: '1', gender_policy: 'any', features: [] };
type Mode = 'create' | 'edit' | 'republish';
const STEPS = ['نظام التأجير', 'تفاصيل العقار', 'الموقع', 'الصور والمراجعة'];
const HEAVY_FIELDS = ['title', 'description', 'city', 'address'];

const fromProperty = (p: Property): FormState => ({
  title: p.title, description: p.description, city: p.city, address: p.address, latitude: p.latitude, longitude: p.longitude,
  rent: String(Number(p.rent)), rooms: String(p.rooms), bathrooms: String(p.bathrooms), halls: String(p.halls), size: Number(p.size) ? String(p.size) : '',
  rental_type: p.rental_type, total_units: String(p.total_units), gender_policy: p.gender_policy, features: Array.isArray(p.features) ? p.features : [],
});

export default function PropertyEditor() {
  const { id } = useParams();
  const editingId = id ? Number(id) : null;
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const universities = useUniversities();
  const fileInput = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(Boolean(editingId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [property, setProperty] = useState<Property | null>(null);
  const [form, setForm] = useState<FormState>(blank);
  const [initial, setInitial] = useState<FormState | null>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [existing, setExisting] = useState<PropertyImage[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    if (!editingId) return;
    let active = true;
    propertiesApi.get(editingId).then((data) => {
      if (!active) return;
      setProperty(data); const state = fromProperty(data); setForm(state); setInitial(state);
      setExisting(data.image_rows ?? []);
      setLoading(false);
    }).catch((err) => { if (active) { setLoadError(errorMessage(err, 'تعذر تحميل العقار')); setLoading(false); } });
    return () => { active = false; };
  }, [editingId]);

  const mode: Mode = !editingId ? 'create' : property && (property.availability_status === 'needs_update' || (property.approval_status === 'rejected' && Number(property.republish_count) > 0)) ? 'republish' : 'edit';
  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => { setForm((current) => ({ ...current, [key]: value })); setErrors((current) => { const next = { ...current }; delete next[key]; return next; }); };
  const typeInfo = RENTAL_TYPES.find((item) => item.value === form.rental_type) ?? RENTAL_TYPES[0];
  const nearest = form.latitude !== null && form.longitude !== null ? distancesFrom(form.latitude, form.longitude, universities)[0] : null;

  const pickType = (value: RentalType) => {
    setForm((current) => ({ ...current, rental_type: value, total_units: value === 'whole' ? '1' : value === 'per_room' ? current.rooms || '2' : String(Math.max(2, Number(current.rooms || 2) * 2)) }));
  };

  const validate = (target: number): Record<string, string> => {
    const next: Record<string, string> = {};
    if (target === 0) {
      if (!(Number(form.rent) > 0)) next.rent = `حدّد السعر ${typeInfo.per}`;
      if (form.rental_type !== 'whole' && !(Number(form.total_units) >= 1)) next.total_units = 'حدّد عدد الوحدات';
    }
    if (target === 1) {
      if (form.title.trim().length < 3) next.title = 'اكتب عنوانًا واضحًا للإعلان';
      if (form.description.trim().length < 10) next.description = 'اكتب وصفًا لا يقل عن ١٠ أحرف';
      if (!(Number(form.rooms) >= 1)) next.rooms = 'عدد الغرف لا يقل عن ١';
      if (!(Number(form.bathrooms) >= 1)) next.bathrooms = 'عدد الحمامات لا يقل عن ١';
    }
    if (target === 2) {
      if (form.city.trim().length < 2) next.city = 'اكتب المدينة';
      if (form.address.trim().length < 3) next.address = 'اكتب العنوان التفصيلي';
      if (form.latitude === null || form.longitude === null) next.latitude = 'حدّد موقع العقار على الخريطة';
      else if (nearest && nearest.distance_km > MAX_DISTANCE_KM) next.latitude = `الموقع بعيد عن الجامعات (أقرب جامعة ${num(nearest.distance_km)} كم)`;
    }
    if (target === 3) {
      const needsFiles = mode === 'create' || mode === 'republish';
      if (needsFiles && (files.length < MIN_IMAGES || files.length > MAX_IMAGES)) next.images = `ارفع من ${num(MIN_IMAGES)} إلى ${num(MAX_IMAGES)} صور`;
      if (mode === 'republish' && !confirm) next.confirm = 'أكد مراجعة البيانات قبل الإرسال';
    }
    return next;
  };

  const goNext = () => { const found = validate(step); setErrors(found); if (Object.keys(found).length === 0) { setStep((value) => Math.min(value + 1, STEPS.length - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); } };
  const goTo = (target: number) => { if (target <= step) { setStep(target); return; } for (let s = step; s < target; s += 1) { const found = validate(s); if (Object.keys(found).length) { setErrors(found); setStep(s); return; } } setStep(target); };

  const addFiles = (list: FileList | File[]) => {
    const accepted: File[] = [];
    for (const file of Array.from(list)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast.error(`الملف ${file.name} ليس بصيغة JPG أو PNG أو WEBP`); continue; }
      if (file.size > 5 * 1024 * 1024) { toast.error(`الصورة ${file.name} أكبر من ٥ ميجابايت`); continue; }
      accepted.push(file);
    }
    setFiles((current) => { const merged = [...current, ...accepted].slice(0, MAX_IMAGES); if (current.length + accepted.length > MAX_IMAGES) toast.warn(`الحد الأقصى ${num(MAX_IMAGES)} صور`); return merged; });
    setErrors((current) => { const next = { ...current }; delete next.images; return next; });
  };

  const buildForm = () => {
    const data = new FormData();
    data.append('title', form.title.trim()); data.append('description', form.description.trim()); data.append('city', form.city.trim()); data.append('address', form.address.trim());
    data.append('latitude', String(form.latitude)); data.append('longitude', String(form.longitude));
    data.append('rent', form.rent); data.append('rooms', form.rooms); data.append('bathrooms', form.bathrooms); data.append('halls', form.halls || '0'); data.append('size', form.size || '0');
    data.append('rental_type', form.rental_type); data.append('total_units', form.rental_type === 'whole' ? '1' : form.total_units); data.append('gender_policy', form.gender_policy);
    data.append('features', JSON.stringify(form.features));
    files.forEach((file) => data.append('images', file));
    return data;
  };

  const showServerErrors = (error: unknown) => {
    const serverErrors = fieldErrors(error);
    setErrors(serverErrors);
    const keys = Object.keys(serverErrors);
    const stepOf = (key: string) => (['rent', 'total_units', 'rental_type', 'gender_policy'].includes(key) ? 0 : ['title', 'description', 'rooms', 'bathrooms', 'halls', 'size', 'features'].includes(key) ? 1 : ['city', 'address', 'latitude', 'longitude'].includes(key) ? 2 : 3);
    if (keys.length) setStep(Math.min(...keys.map(stepOf)));
    toast.error(errorMessage(error));
  };

  const submit = async () => {
    for (let s = 0; s <= 3; s += 1) { const found = validate(s); if (Object.keys(found).length) { setErrors(found); setStep(s); return; } }
    setBusy(true);
    try {
      if (mode === 'create') {
        const result = await propertiesApi.create(buildForm());
        toast.success(result.message);
        navigate('/owner/properties', { replace: true });
      } else if (mode === 'republish' && editingId) {
        const data = buildForm(); data.append('confirm_reviewed', 'true');
        const result = await propertiesApi.republish(editingId, data);
        toast.success(result.message);
        navigate('/owner/properties', { replace: true });
      } else if (editingId && initial) {
        const changes: Record<string, unknown> = {};
        (['title', 'description', 'city', 'address'] as const).forEach((key) => { if (form[key].trim() !== initial[key]) changes[key] = form[key].trim(); });
        (['rent', 'rooms', 'bathrooms', 'halls', 'size'] as const).forEach((key) => { if (form[key] !== initial[key]) changes[key] = Number(form[key] || 0); });
        if (form.gender_policy !== initial.gender_policy) changes.gender_policy = form.gender_policy;
        if (form.rental_type !== initial.rental_type || form.total_units !== initial.total_units) { changes.rental_type = form.rental_type; changes.total_units = form.rental_type === 'whole' ? 1 : Number(form.total_units); }
        if (JSON.stringify(form.features) !== JSON.stringify(initial.features)) changes.features = form.features;
        if (form.latitude !== initial.latitude || form.longitude !== initial.longitude) { changes.latitude = form.latitude; changes.longitude = form.longitude; }
        if (Object.keys(changes).length === 0) { toast.info('لم تُجرِ أي تعديلات'); navigate('/owner/properties'); return; }
        const result = await propertiesApi.update(editingId, changes);
        toast.success(result.message);
        navigate('/owner/properties', { replace: true });
      }
    } catch (error) { showServerErrors(error); } finally { setBusy(false); }
  };

  const uploadExtra = async (list: FileList | null) => {
    if (!list || !editingId) return;
    setImageBusy(true);
    try {
      const result = await propertiesApi.addImages(editingId, Array.from(list));
      setExisting(result.images);
      toast.success(result.message);
      if (result.sent_to_review) setProperty((current) => (current ? { ...current, approval_status: 'pending' } : current));
    } catch (error) { toast.error(errorMessage(error)); } finally { setImageBusy(false); }
  };
  const removeExisting = async (image: PropertyImage) => {
    if (!editingId) return;
    setImageBusy(true);
    try { const result = await propertiesApi.removeImage(editingId, image.id); setExisting(result.images); toast.success(result.message); } catch (error) { toast.error(errorMessage(error)); } finally { setImageBusy(false); }
  };
  if (user && user.role !== 'owner' && user.role !== 'admin') return null;
  if (loading) return <PageLoader />;
  if (loadError) return <ErrorState message={loadError} />;
  if (property && property.owner_id !== user?.id && user?.role !== 'admin') return <ErrorState message="لا تملك صلاحية تعديل هذا العقار" />;

  const previewProperty: Property = {
    id: 0, owner_id: 0, title: form.title || 'عنوان إعلانك', description: form.description, city: form.city || 'المدينة', address: form.address || 'العنوان', rent: Number(form.rent || 0), rooms: Number(form.rooms || 0),
    bathrooms: Number(form.bathrooms || 0), halls: 0, size: Number(form.size || 0), latitude: form.latitude, longitude: form.longitude, distance_km: nearest?.distance_km ?? null, distance_university: nearest?.name ?? null,
    university_id: nearest?.id ?? null, rental_type: form.rental_type, gender_policy: form.gender_policy, total_units: Number(form.total_units || 1), available_units: Number(form.total_units || 1), approval_status: 'pending', availability_status: 'available',
    features: form.features, average_rating: 0, review_count: 0, main_image: files[0] ? previews[0] : existing[0]?.image_url ?? null,
  };
  const heavyChanged = initial ? HEAVY_FIELDS.some((key) => (form as unknown as Record<string, string>)[key].trim() !== (initial as unknown as Record<string, string>)[key]) || form.latitude !== initial.latitude || form.longitude !== initial.longitude : false;

  return (
    <div className="mx-auto max-w-6xl">
      <Link to="/owner/properties" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700"><ArrowRight size={16} />عقاراتي</Link>
      <h1 className="text-[30px] font-bold leading-tight text-ink-900">{mode === 'create' ? 'إضافة عقار جديد' : mode === 'republish' ? 'تحديث العقار وإعادة نشره' : 'تعديل العقار'}</h1>
      <p className="mt-1 text-ink-500">{mode === 'create' ? 'أدخل بيانات عقارك بدقة. يراجعه فريقنا قبل ظهوره للطلاب.' : mode === 'republish' ? 'لضمان حداثة المعلومات، راجع كل البيانات وارفع صورًا جديدة ثم أعد الإرسال للمراجعة.' : 'حدّث بيانات إعلانك.'}</p>

      {mode === 'republish' && <div className="mt-5"><Alert tone="warn" title={property?.approval_status === 'rejected' ? 'تم رفض الإعلان' : 'انتهى آخر إيجار لهذا العقار'}>{property?.rejection_reason ? `${property.rejection_reason}. ` : ''}لا يمكن استخدام صور سابقة؛ ارفع من {num(MIN_IMAGES)} إلى {num(MAX_IMAGES)} صور جديدة.</Alert></div>}
      {mode === 'edit' && property?.approval_status === 'approved' && <div className="mt-5"><Alert tone="info" title="كيف تعمل التعديلات؟">تعديل السعر والغرف والمرافق يظهر فورًا. تعديل العنوان أو الوصف أو الموقع أو الصور يعيد العقار للمراجعة ويُخفى مؤقتًا حتى اعتماده.</Alert></div>}
      {mode === 'edit' && property?.approval_status === 'rejected' && <div className="mt-5"><Alert tone="bad" title="سبب الرفض">{property.rejection_reason}. عدّل ما يلزم ثم احفظ لإعادة الإرسال للمراجعة.</Alert></div>}

      <ol className="mt-7 grid grid-cols-4 gap-2" aria-label="خطوات النموذج">
        {STEPS.map((label, index) => (
          <li key={label}><button type="button" onClick={() => goTo(index)} aria-current={index === step} className="group w-full text-start">
            <span className={cx('block h-1.5 rounded-full transition', index < step ? 'bg-brand-600' : index === step ? 'bg-sand-400' : 'bg-ink-200')} />
            <span className={cx('mt-2 flex items-center gap-2 text-sm font-semibold', index === step ? 'text-ink-900' : 'text-ink-400')}><span className={cx('grid size-6 place-items-center rounded-full text-xs', index < step ? 'bg-brand-600 text-white' : index === step ? 'bg-sand-400 text-ink-950' : 'bg-ink-200 text-ink-500')}>{index < step ? <Check size={13} /> : num(index + 1)}</span><span className="hidden sm:inline">{label}</span></span>
          </button></li>))}
      </ol>

      <div className="mt-7 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          {step === 0 && (
            <div className="space-y-6">
              <div><h2 className="mb-1 text-xl font-bold text-ink-900">كيف تريد تأجير العقار؟</h2><p className="mb-4 text-sm text-ink-500">الطلاب يعيشون كمجموعات. اختر الطريقة التي تناسبك، ويمكنك تغييرها لاحقًا ما دام لا توجد إيجارات سارية.</p>
                <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="نظام التأجير">
                  {RENTAL_TYPES.map((type) => { const Icon = type.value === 'whole' ? Sofa : type.value === 'per_room' ? DoorOpen : BedDouble; return (
                    <button key={type.value} type="button" role="radio" aria-checked={form.rental_type === type.value} onClick={() => pickType(type.value)} className={cx('flex flex-col items-start gap-2 rounded-2xl border-2 p-5 text-start transition', form.rental_type === type.value ? 'border-brand-600 bg-brand-50 shadow-card' : 'border-ink-200 bg-white hover:border-ink-300')}>
                      <span className={cx('grid size-12 place-items-center rounded-xl', form.rental_type === type.value ? 'bg-brand-700 text-white' : 'bg-ink-100 text-ink-500')}><Icon size={24} /></span>
                      <span className="text-lg font-bold text-ink-900">{type.title}</span><span className="text-[13px] leading-6 text-ink-500">{type.hint}</span>
                    </button>); })}
                </div>
              </div>
              <Card className="space-y-5 p-6">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={`السعر ${typeInfo.per} (ج.م)`} required error={errors.rent}><Input type="number" inputMode="numeric" min={0} value={form.rent} invalid={Boolean(errors.rent)} onChange={(event) => set('rent', event.target.value)} /></Field>
                  {form.rental_type !== 'whole' && <Field label={form.rental_type === 'per_bed' ? 'عدد الأسرّة المتاحة للتأجير' : 'عدد الغرف المتاحة للتأجير'} required error={errors.total_units} hint="تُحسب الأماكن المتاحة تلقائيًا مع كل إيجار."><Input type="number" min={1} max={20} value={form.total_units} invalid={Boolean(errors.total_units)} onChange={(event) => set('total_units', event.target.value)} /></Field>}
                </div>
                <Field label="مخصص لـ" hint="اختر نوع الطلاب المسموح بهم. سيُمنع غيرهم من إرسال طلب."><div className="flex flex-wrap gap-2">{GENDER_POLICIES.map((g) => (<button key={g.value} type="button" aria-pressed={form.gender_policy === g.value} onClick={() => set('gender_policy', g.value)} className={cx('rounded-full border px-4 py-2 text-sm font-semibold transition', form.gender_policy === g.value ? 'border-brand-700 bg-brand-700 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300')}>{g.label}</button>))}</div></Field>
              </Card>
            </div>
          )}

          {step === 1 && (
            <Card className="space-y-5 p-6">
              <Field label="عنوان الإعلان" required error={errors.title} hint="مثال: شقة مفروشة ٣ غرف قريبة من بوابة الجامعة"><Input value={form.title} invalid={Boolean(errors.title)} maxLength={200} onChange={(event) => set('title', event.target.value)} /></Field>
              <Field label="وصف العقار" required error={errors.description} hint="اذكر الطابق والتشطيب وقواعد السكن ووسائل المواصلات القريبة. لا تكتب أرقام هواتف هنا."><Textarea value={form.description} invalid={Boolean(errors.description)} maxLength={3000} onChange={(event) => set('description', event.target.value)} className="min-h-36" /></Field>
              <div className="grid gap-5 sm:grid-cols-4">
                <Field label="الغرف" required error={errors.rooms}><Input type="number" min={1} value={form.rooms} onChange={(event) => set('rooms', event.target.value)} /></Field>
                <Field label="الحمامات" required error={errors.bathrooms}><Input type="number" min={1} value={form.bathrooms} onChange={(event) => set('bathrooms', event.target.value)} /></Field>
                <Field label="الصالات"><Input type="number" min={0} value={form.halls} onChange={(event) => set('halls', event.target.value)} /></Field>
                <Field label="المساحة (م²)"><Input type="number" min={0} value={form.size} onChange={(event) => set('size', event.target.value)} /></Field>
              </div>
              <Field label="المرافق والمميزات"><div className="flex flex-wrap gap-2">{FEATURES.map((feature) => { const on = form.features.includes(feature.key); return (<button key={feature.key} type="button" aria-pressed={on} onClick={() => set('features', on ? form.features.filter((key) => key !== feature.key) : [...form.features, feature.key])} className={cx('inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition', on ? 'border-brand-700 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300')}>{on && <Check size={14} />}{feature.label}</button>); })}</div></Field>
            </Card>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <Card className="space-y-5 p-6">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="المدينة" required error={errors.city}><Input value={form.city} invalid={Boolean(errors.city)} onChange={(event) => set('city', event.target.value)} placeholder="مثال: الجيزة" /></Field>
                  <Field label="العنوان التفصيلي" required error={errors.address}><Input value={form.address} invalid={Boolean(errors.address)} onChange={(event) => set('address', event.target.value)} placeholder="الشارع، رقم العقار، علامة مميزة" /></Field>
                </div>
              </Card>
              <div><h2 className="mb-1 text-xl font-bold text-ink-900">حدّد موقع العقار على الخريطة</h2><p className="mb-3 text-sm text-ink-500">نحسب المسافة لكل جامعة من هذه النقطة. يجب أن يكون العقار ضمن {num(MAX_DISTANCE_KM)} كم من إحدى الجامعات (الدوائر المنقطة). اسحب الدبوس لضبط الموقع بدقة.</p>
                <LocationPicker lat={form.latitude} lng={form.longitude} universities={universities} error={errors.latitude} onChange={(lat, lng) => { setForm((current) => ({ ...current, latitude: lat, longitude: lng })); setErrors((current) => { const next = { ...current }; delete next.latitude; return next; }); }} /></div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              {mode === 'edit' ? (
                <Card className="p-6">
                  <h2 className="mb-1 text-xl font-bold text-ink-900">صور العقار ({num(existing.length)}/{num(MAX_IMAGES)})</h2>
                  <p className="mb-4 text-sm text-ink-500">يجب ألا يقل العدد عن {num(MIN_IMAGES)}. إضافة صورة أو حذفها يعيد الإعلان للمراجعة.</p>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {existing.map((image, index) => (<li key={image.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-ink-100"><img src={imageUrl(image.image_url)} alt="" className="size-full object-cover" />{index === 0 && <span className="absolute start-2 top-2 rounded-full bg-sand-400 px-2 py-0.5 text-[11px] font-bold text-ink-950">الغلاف</span>}<button type="button" disabled={imageBusy || existing.length <= MIN_IMAGES} onClick={() => removeExisting(image)} className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-white/95 text-bad-600 opacity-0 shadow transition hover:bg-white disabled:hidden group-hover:opacity-100 focus:opacity-100" aria-label="حذف الصورة"><Trash2 size={15} /></button></li>))}
                    {existing.length < MAX_IMAGES && <li><label className="grid aspect-[4/3] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-ink-300 text-ink-500 transition hover:border-brand-500 hover:text-brand-700"><span className="flex flex-col items-center gap-1 text-sm font-semibold"><ImagePlus size={22} />{imageBusy ? 'جاري الرفع…' : 'إضافة صور'}</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={imageBusy} onChange={(event) => { void uploadExtra(event.target.files); event.target.value = ''; }} /></label></li>}
                  </ul>
                </Card>
              ) : (
                <Card className="p-6">
                  <h2 className="mb-1 text-xl font-bold text-ink-900">صور العقار {mode === 'republish' && '(جديدة)'}</h2>
                  <p className="mb-4 text-sm text-ink-500">من {num(MIN_IMAGES)} إلى {num(MAX_IMAGES)} صور بصيغة JPG أو PNG أو WEBP، حتى ٥ ميجابايت للصورة. الصورة الأولى هي الغلاف.</p>
                  <div onDragOver={(event) => { event.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(event) => { event.preventDefault(); setDrag(false); addFiles(event.dataTransfer.files); }}
                    className={cx('grid place-items-center rounded-2xl border-2 border-dashed p-8 text-center transition', drag ? 'border-brand-500 bg-brand-50' : errors.images ? 'border-bad-600 bg-bad-50' : 'border-ink-300 bg-ink-50')}>
                    <UploadCloud size={36} className="mb-2 text-brand-600" /><p className="font-bold text-ink-800">اسحب الصور هنا أو</p>
                    <Button className="mt-2" variant="secondary" onClick={() => fileInput.current?.click()}>اختر من جهازك</Button>
                    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.target.value = ''; }} />
                  </div>
                  {errors.images && <p role="alert" className="mt-2 text-[13px] font-medium text-bad-600">{errors.images}</p>}
                  {files.length > 0 && (<ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{files.map((file, index) => (
                    <li key={file.name + index} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-ink-100"><img src={previews[index]} alt="" className="size-full object-cover" />
                      {index === 0 && <span className="absolute start-2 top-2 rounded-full bg-sand-400 px-2 py-0.5 text-[11px] font-bold text-ink-950">الغلاف</span>}
                      <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-ink-950/70 p-2 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        {index > 0 ? <button type="button" className="grid size-8 place-items-center rounded-full bg-white/95 text-sand-600" aria-label="اجعلها الغلاف" onClick={() => setFiles((current) => [current[index], ...current.filter((_, i) => i !== index)])}><Star size={15} /></button> : <span />}
                        <button type="button" className="grid size-8 place-items-center rounded-full bg-white/95 text-bad-600" aria-label="حذف" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
                      </div></li>))}</ul>)}
                  <p className="mt-3 text-sm font-semibold text-ink-600">{num(files.length)} / {num(MAX_IMAGES)} صور</p>
                </Card>
              )}
              <Card className="p-6">
                <h2 className="mb-3 text-xl font-bold text-ink-900">مراجعة أخيرة</h2>
                <dl className="grid gap-3 text-[15px] sm:grid-cols-2">
                  <div><dt className="text-xs font-semibold text-ink-400">النظام</dt><dd className="font-semibold">{typeInfo.title}{form.rental_type !== 'whole' && ` · ${num(form.total_units)} وحدة`}</dd></div>
                  <div><dt className="text-xs font-semibold text-ink-400">السعر</dt><dd className="font-semibold">{num(form.rent)} ج.م {typeInfo.per}</dd></div>
                  <div><dt className="text-xs font-semibold text-ink-400">الموقع</dt><dd className="font-semibold">{form.city} · {form.address}</dd></div>
                  <div><dt className="text-xs font-semibold text-ink-400">أقرب جامعة</dt><dd className="font-semibold">{nearest ? `${nearest.name} (${num(nearest.distance_km)} كم)` : '—'}</dd></div>
                </dl>
                {mode === 'edit' && heavyChanged && property?.approval_status === 'approved' && <div className="mt-4"><Alert tone="warn">عدّلت عنوانًا أو وصفًا أو موقعًا، لذا سيعود الإعلان للمراجعة وسيُخفى حتى اعتماده.</Alert></div>}
                {mode === 'republish' && (<label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-ink-50 p-4"><input type="checkbox" className="mt-1 size-5 accent-brand-700" checked={confirm} onChange={(event) => { setConfirm(event.target.checked); setErrors((c) => { const n = { ...c }; delete n.confirm; return n; }); }} /><span className="text-sm leading-7 text-ink-700">راجعت بيانات العقار وأؤكد أنها صحيحة ومحدّثة.{errors.confirm && <span className="block font-semibold text-bad-600">{errors.confirm}</span>}</span></label>)}
              </Card>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            <Button variant="secondary" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}>السابق</Button>
            {step < STEPS.length - 1 ? <Button onClick={goNext}>التالي</Button> : <Button variant="accent" size="lg" loading={busy} onClick={submit}>{mode === 'create' ? 'إرسال للمراجعة' : mode === 'republish' ? 'إرسال لإعادة المراجعة' : 'حفظ التعديلات'}</Button>}
          </div>
        </div>

        <aside className="hidden lg:block"><div className="sticky top-24"><p className="mb-3 text-sm font-bold text-ink-500">معاينة إعلانك</p><div className="pointer-events-none"><PropertyCard property={previewProperty} /></div>
          {nearest && <p className="mt-3 text-center text-xs text-ink-500">ستُسند العقار تلقائيًا إلى «{nearest.name}»</p>}</div></aside>
      </div>
    </div>
  );
}
