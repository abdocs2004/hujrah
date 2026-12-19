import { useEffect, useState } from 'react';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '../ui';
import { propertiesApi, rentalsApi } from '../../services/endpoints';
import type { Property } from '../../types';
import { addDays, money } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

interface Props { open: boolean; onClose: () => void; onDone: () => void; properties: Property[]; initialPropertyId?: number | null }

export const NewRentalDialog = ({ open, onClose, onDone, properties, initialPropertyId }: Props) => {
  const toast = useToast();
  const eligible = properties.filter((p) => p.approval_status === 'approved' && p.availability_status === 'available' && p.available_units > 0);
  const [propertyId, setPropertyId] = useState('');
  const [candidates, setCandidates] = useState<Array<{ id: number; name: string; university_name: string | null }>>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [start, setStart] = useState(addDays(3));
  const [end, setEnd] = useState(addDays(3 + 180));
  const [rent, setRent] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const property = eligible.find((p) => String(p.id) === propertyId) ?? null;

  useEffect(() => {
    if (!open) return;
    setError(null); setSelected([]); setNotes('');
    const first = initialPropertyId && eligible.some((p) => p.id === initialPropertyId) ? String(initialPropertyId) : eligible[0] ? String(eligible[0].id) : '';
    setPropertyId(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!propertyId) { setCandidates([]); return; }
    propertiesApi.candidates(Number(propertyId)).then(setCandidates).catch(() => setCandidates([]));
    const found = eligible.find((p) => String(p.id) === propertyId);
    if (found) setRent(String(Number(found.rent)));
    setSelected([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propertyId]);

  const whole = property?.rental_type === 'whole';
  const maxPick = property ? (whole ? 1 : Math.max(1, property.available_units)) : 1;
  const toggle = (id: number) => setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : current.length >= maxPick ? (maxPick === 1 ? [id] : current) : [...current, id]));

  const submit = async () => {
    setError(null);
    if (!property) { setError('اختر العقار'); return; }
    if (!selected.length) { setError('اختر طالبًا واحدًا على الأقل'); return; }
    if (end <= start) { setError('تاريخ النهاية يجب أن يكون بعد البداية'); return; }
    setBusy(true);
    try {
      await rentalsApi.create({ property_id: property.id, student_ids: selected, start_date: start, end_date: end, rent_amount: Number(rent) || undefined, notes: notes.trim() || undefined });
      toast.success('تم إرسال الاقتراح للطالب. له سبعة أيام ليرد');
      onDone(); onClose();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="تسجيل إيجار جديد" size="lg" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!eligible.length} onClick={submit}>إرسال للطالب</Button></>}>
      {eligible.length === 0 ? <Alert tone="warn" title="لا توجد عقارات متاحة للتأجير">يجب أن يكون لديك عقار معتمد وله أماكن متاحة.</Alert> : (
        <div className="space-y-5">
          {error && <Alert tone="bad">{error}</Alert>}
          <Field label="العقار"><Select value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>{eligible.map((p) => <option key={p.id} value={p.id}>{p.title} · {rentalTypeOf(p.rental_type).title}</option>)}</Select></Field>
          <Field label={whole ? 'الطالب المستأجر' : `الطلاب (حتى ${maxPick.toLocaleString('ar-EG')})`} hint="تظهر هنا قائمة الطلاب الذين راسلوك بخصوص هذا العقار. اطلب من الطالب مراسلتك من صفحة العقار إن لم يظهر.">
            {candidates.length === 0 ? <p className="rounded-xl bg-ink-100 p-4 text-sm text-ink-600">لا يوجد طلاب راسلوك بخصوص هذا العقار بعد.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">{candidates.map((c) => (
                <li key={c.id}><button type="button" onClick={() => toggle(c.id)} aria-pressed={selected.includes(c.id)} className={cx('w-full rounded-xl border-2 p-3 text-start transition', selected.includes(c.id) ? 'border-brand-600 bg-brand-50' : 'border-ink-200 hover:border-ink-300')}><span className="block font-bold text-ink-900">{c.name}</span><span className="text-xs text-ink-500">{c.university_name ?? 'جامعة غير محددة'}</span></button></li>))}</ul>)}
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="البداية"><Input type="date" min={addDays(0)} value={start} onChange={(event) => setStart(event.target.value)} /></Field>
            <Field label="النهاية"><Input type="date" min={start} value={end} onChange={(event) => setEnd(event.target.value)} /></Field>
            <Field label="الإيجار الشهري (ج.م)" hint={property ? `سعر الإعلان ${money(property.rent)}` : undefined}><Input type="number" min={0} value={rent} onChange={(event) => setRent(event.target.value)} /></Field>
          </div>
          <Field label="ملاحظات الاتفاق (اختياري)" hint="مثل التأمين أو مواعيد السداد المتفق عليها. المنصة لا تستقبل أموالًا."><Textarea value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} className="min-h-20" /></Field>
        </div>
      )}
    </Modal>
  );
};
