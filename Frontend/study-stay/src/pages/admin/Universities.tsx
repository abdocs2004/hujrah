import { useEffect, useState } from 'react';
import { MapPin, Pencil } from 'lucide-react';
import { adminApi } from '../../services/endpoints';
import { useAsync } from '../../lib/useAsync';
import type { University } from '../../types';
import { Alert, Button, Card, ErrorState, Field, Input, Modal, PageHeader, PageLoader } from '../../components/ui';
import { LocationPicker } from '../../components/map/LocationPicker';
import { useToast } from '../../context/ToastContext';
import { useUniversities } from '../../context/UniversitiesContext';
import { errorMessage } from '../../lib/errors';
import { num } from '../../lib/format';

type Row = University & { properties: number };

export default function AdminUniversities() {
  const toast = useToast();
  const all = useUniversities();
  const { data, loading, error, reload } = useAsync(() => adminApi.universities(), []);
  const [edit, setEdit] = useState<Row | null>(null);
  const [form, setForm] = useState({ name: '', city: '', lat: null as number | null, lng: null as number | null });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (edit) setForm({ name: edit.name, city: edit.city, lat: edit.latitude, lng: edit.longitude }); }, [edit]);
  if (loading) return <PageLoader />;
  if (error || !data) return <ErrorState message={error ?? 'تعذر التحميل'} onRetry={reload} />;

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try { await adminApi.updateUniversity(edit.id, { name: form.name.trim(), city: form.city.trim(), ...(form.lat !== null && form.lng !== null ? { latitude: form.lat, longitude: form.lng } : {}) }); toast.success('تم تحديث الجامعة وإعادة حساب مسافات العقارات'); setEdit(null); await reload(true); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="الجامعات" subtitle="إحداثيات الجامعات هي أساس حساب المسافة. عدّلها بدقة، وستُعاد حسابات مسافات العقارات تلقائيًا." />
      <div className="mb-5"><Alert tone="info">الإحداثيات الأولية تقريبية لمواقع الحرم الرئيسي. راجعها وصحّحها من الخريطة.</Alert></div>
      <div className="grid gap-4 md:grid-cols-2">
        {data.map((u) => (<Card key={u.id} className="flex items-center justify-between gap-4 p-5"><div><h2 className="font-display text-xl font-bold text-ink-900">{u.name}</h2><p className="text-sm text-ink-500">{u.city} · {num(u.properties)} عقار</p><p dir="ltr" className="mt-1 flex items-center justify-end gap-1.5 text-start text-xs text-ink-400"><MapPin size={13} />{u.latitude?.toFixed(4) ?? '—'}, {u.longitude?.toFixed(4) ?? '—'}</p></div><Button variant="secondary" size="sm" onClick={() => setEdit(u)}><Pencil size={15} />تعديل</Button></Card>))}
      </div>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title="تعديل الجامعة" size="lg" footer={<><Button variant="ghost" onClick={() => setEdit(null)}>إلغاء</Button><Button loading={busy} onClick={save}>حفظ</Button></>}>
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="الاسم"><Input value={form.name} onChange={(event) => setForm((c) => ({ ...c, name: event.target.value }))} /></Field><Field label="المدينة"><Input value={form.city} onChange={(event) => setForm((c) => ({ ...c, city: event.target.value }))} /></Field></div>
          <Field label="موقع الجامعة على الخريطة" hint="اضغط على الخريطة أو اسحب الدبوس لتحديد موقع الحرم."><LocationPicker lat={form.lat} lng={form.lng} universities={all.filter((x) => x.id !== edit?.id)} onChange={(lat, lng) => setForm((c) => ({ ...c, lat, lng }))} /></Field>
        </div>
      </Modal>
    </div>
  );
}
