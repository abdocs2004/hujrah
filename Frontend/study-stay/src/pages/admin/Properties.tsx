import { useEffect, useState } from 'react';
import { BadgeCheck, Check, ExternalLink, RefreshCw, Trash2, X } from 'lucide-react';
import { adminApi, type AdminProperty, type AdminPropertyDetail } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Alert, Avatar, Badge, Button, ConfirmDialog, Input, Modal, PageHeader, Segmented, Spinner } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PropertyLocationMap } from '../../components/map/PropertyLocationMap';
import { Gallery } from '../../components/property/Gallery';
import { useToast } from '../../context/ToastContext';
import { useDebounced } from '../../lib/useAsync';
import { errorMessage } from '../../lib/errors';
import { featureLabel, rentalTypeOf, genderLabel } from '../../lib/constants';
import { dateAr, distanceLabel, money, num } from '../../lib/format';
import { imageUrl } from '../../lib/imageUrl';
import { useUniversities } from '../../context/UniversitiesContext';
import { distancesFrom } from '../../lib/geo';

type Status = 'pending' | 'approved' | 'rejected' | '';

export default function AdminProperties() {
  const toast = useToast();
  const [status, setStatus] = useState<Status>('pending');
  const [text, setText] = useState('');
  const search = useDebounced(text, 400);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const list = usePaged((page) => adminApi.properties({ status, search, page, limit: 15 }), [status, search]);

  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="مراجعة العقارات" subtitle="راجع الإعلانات الجديدة والتعديلات وإعادة النشر قبل ظهورها للطلاب." />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented value={status} onChange={setStatus} options={[{ value: 'pending', label: 'بانتظار المراجعة' }, { value: 'approved', label: 'معتمدة' }, { value: 'rejected', label: 'مرفوضة' }, { value: '', label: 'الكل' }]} />
        <div className="w-64"><Input placeholder="بحث بالعنوان أو المالك…" value={text} onChange={(event) => setText(event.target.value)} /></div>
      </div>
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle={status === 'pending' ? 'لا توجد عقارات تنتظر المراجعة ✓' : 'لا توجد نتائج'}
        columns={[
          { header: 'العقار', cell: (p: AdminProperty) => (<div className="flex items-center gap-3"><div className="size-14 shrink-0 overflow-hidden rounded-xl bg-ink-100">{p.main_image && <img src={imageUrl(p.main_image)} alt="" className="size-full object-cover" loading="lazy" />}</div><div className="min-w-0"><p className="max-w-[260px] truncate font-bold text-ink-900">{p.title}</p><p className="text-xs text-ink-500">{p.city} · {rentalTypeOf(p.rental_type).title} · {money(p.rent)}</p></div></div>) },
          { header: 'المالك', cell: (p) => (<span className="flex items-center gap-1.5 font-semibold text-ink-800">{p.owner_name}{Boolean(p.owner_verified) && <BadgeCheck size={15} className="text-brand-600" />}</span>) },
          { header: 'الجامعة', cell: (p) => (<span className="text-ink-600">{p.university_name ?? '—'}{p.distance_km !== null && ` · ${distanceLabel(Number(p.distance_km))}`}</span>) },
          { header: 'الحالة', cell: (p) => (<div className="flex flex-wrap gap-1.5"><StatusBadge kind="property" value={p.approval_status} />{Boolean(p.is_republish) && p.approval_status === 'pending' && <Badge tone="info"><RefreshCw size={11} />إعادة نشر</Badge>}{Boolean(p.is_edit) && !p.is_republish && <Badge tone="sand">تعديل</Badge>}</div>) },
          { header: 'التاريخ', cell: (p) => <span className="whitespace-nowrap text-ink-500">{dateAr(p.created_at, false)}</span> },
          { header: '', cell: (p) => <Button size="sm" variant={p.approval_status === 'pending' ? 'primary' : 'secondary'} onClick={() => setReviewing(p.id)}>{p.approval_status === 'pending' ? 'مراجعة' : 'عرض'}</Button> },
        ]} />
      <ReviewModal id={reviewing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); list.reload(); }} toast={toast} />
    </div>
  );
}

const ReviewModal = ({ id, onClose, onDone, toast }: { id: number | null; onClose: () => void; onDone: () => void; toast: ReturnType<typeof useToast> }) => {
  const universities = useUniversities();
  const [data, setData] = useState<AdminPropertyDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reject, setReject] = useState(false);
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) { setData(null); return; }
    setData(null); setError(null);
    adminApi.property(id).then(setData).catch((err) => setError(errorMessage(err)));
  }, [id]);

  const approve = async () => { if (!id) return; setBusy(true); try { await adminApi.approve(id); toast.success('تم اعتماد العقار'); onDone(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); } };
  const features = Array.isArray(data?.features) ? data.features : typeof data?.features === 'string' ? (() => { try { return JSON.parse(data.features as string) as string[]; } catch { return []; } })() : [];
  const nearby = data?.latitude != null && data.longitude != null ? distancesFrom(Number(data.latitude), Number(data.longitude), universities) : [];
  const snapshot = data?.republish_snapshot as Record<string, unknown> | null;

  return (
    <Modal open={Boolean(id)} onClose={onClose} title={data ? data.title : 'مراجعة العقار'} size="lg"
      footer={data && (<>
        <Button variant="dangerSoft" onClick={() => setRemove(true)}><Trash2 size={16} />حذف</Button>
        {data.approval_status !== 'rejected' && <Button variant="secondary" onClick={() => setReject(true)}><X size={16} />رفض</Button>}
        {data.approval_status !== 'approved' && <Button loading={busy} onClick={approve}><Check size={16} />اعتماد</Button>}
      </>)}>
      {error ? <Alert tone="bad">{error}</Alert> : !data ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div> : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2"><StatusBadge kind="property" value={data.approval_status} />{Boolean(data.is_republish) && <Badge tone="info">إعادة نشر #{num(data.republish_count)}</Badge>}{Boolean(data.is_edit) && <Badge tone="sand">تعديل بعد الاعتماد</Badge>}{data.gender_policy !== 'any' && <Badge tone="sand">{genderLabel(data.gender_policy)}</Badge>}</div>
          {data.rejection_reason && <Alert tone="bad" title="سبب الرفض السابق">{data.rejection_reason}</Alert>}
          <Gallery images={data.current_images.map((image) => image.image_url)} title={data.title} />
          {data.current_images.length < 3 && <Alert tone="warn">عدد الصور أقل من ٣ ولا يمكن الاعتماد.</Alert>}
          <dl className="grid gap-4 text-[15px] sm:grid-cols-3">
            <div><dt className="text-xs font-semibold text-ink-400">السعر</dt><dd className="font-bold text-brand-800">{money(data.rent)} {rentalTypeOf(data.rental_type).per}</dd></div>
            <div><dt className="text-xs font-semibold text-ink-400">الوحدات</dt><dd className="font-semibold">{num(data.total_units)} · {num(data.rooms)} غرف · {num(data.bathrooms)} حمام</dd></div>
            <div><dt className="text-xs font-semibold text-ink-400">المساحة</dt><dd className="font-semibold">{Number(data.size) ? `${num(data.size)} م²` : '—'}</dd></div>
            <div className="sm:col-span-3"><dt className="text-xs font-semibold text-ink-400">العنوان</dt><dd className="font-semibold">{data.city} · {data.address}</dd></div>
            <div className="sm:col-span-3"><dt className="text-xs font-semibold text-ink-400">المالك</dt><dd className="flex flex-wrap items-center gap-3 font-semibold"><Avatar name={data.owner_name} size={28} />{data.owner_name}{Boolean(data.owner_verified) && <Badge tone="ok">موثّق</Badge>}<span dir="ltr" className="text-ink-500">{data.owner_phone}</span><span dir="ltr" className="text-ink-500">{data.owner_email}</span></dd></div>
          </dl>
          <div><p className="mb-1 text-xs font-semibold text-ink-400">الوصف</p><p className="whitespace-pre-line rounded-xl bg-ink-50 p-4 leading-8 text-ink-800">{data.description}</p></div>
          {features.length > 0 && <div className="flex flex-wrap gap-2">{features.map((f) => <Badge key={f} tone="muted">{featureLabel(f)}</Badge>)}</div>}
          {snapshot && <Alert tone="info" title="مقارنة مع النسخة السابقة"><ul className="mt-1 space-y-1">{(['rent', 'rooms', 'bathrooms', 'size', 'rental_type', 'total_units'] as const).map((key) => { const before = snapshot[key]; const now = (data.current_data ?? {})[key]; return String(before) === String(now) ? null : <li key={key}>{key === 'rent' ? 'السعر' : key === 'rooms' ? 'الغرف' : key === 'bathrooms' ? 'الحمامات' : key === 'size' ? 'المساحة' : key === 'rental_type' ? 'نظام التأجير' : 'الوحدات'}: {String(before)} ← <b>{String(now)}</b></li>; })}</ul></Alert>}
          {data.latitude !== null && data.longitude !== null && (<div><p className="mb-2 text-xs font-semibold text-ink-400">الموقع على الخريطة · أقرب جامعة: {nearby[0] ? `${nearby[0].name} (${distanceLabel(nearby[0].distance_km)})` : '—'}</p><div className="h-72 overflow-hidden rounded-2xl border border-ink-200"><PropertyLocationMap lat={Number(data.latitude)} lng={Number(data.longitude)} universities={nearby.map((n) => ({ id: n.id, name: n.name, latitude: n.latitude as number, longitude: n.longitude as number, distance_km: n.distance_km }))} /></div><a className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=17/${data.latitude}/${data.longitude}`}><ExternalLink size={14} />فتح في OpenStreetMap</a></div>)}
        </div>
      )}
      <ConfirmDialog open={reject} onClose={() => setReject(false)} title="رفض العقار" confirmLabel="رفض العقار" danger reasonLabel="سبب الرفض (يصل للمالك)" reasonRequired onConfirm={async (reason) => { if (!id) return; try { await adminApi.reject(id, reason); toast.success('تم رفض العقار'); setReject(false); onDone(); } catch (err) { toast.error(errorMessage(err)); } }} />
      <ConfirmDialog open={remove} onClose={() => setRemove(false)} title="حذف العقار" confirmLabel="حذف" danger reasonLabel="سبب الحذف (يصل للمالك)" reasonRequired message="إذا كان للعقار سجل إيجارات سيُؤرشف ويُحفظ السجل، وإلا يُحذف نهائيًا." onConfirm={async (reason) => { if (!id) return; try { await adminApi.removeProperty(id, reason); toast.success('تم حذف العقار'); setRemove(false); onDone(); } catch (err) { toast.error(errorMessage(err)); } }} />
    </Modal>
  );
};
