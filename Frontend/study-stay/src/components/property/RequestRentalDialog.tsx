import { useState } from 'react';
import { Button, Field, Input, Modal, Textarea } from '../ui';
import { addDays, dateAr, money } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { rentalsApi } from '../../services/endpoints';
import { useToast } from '../../context/ToastContext';
import { errorMessage, errorCode } from '../../lib/errors';
import type { Property } from '../../types';

export const RequestRentalDialog = ({ open, onClose, property, onDone }: { open: boolean; onClose: () => void; property: Property; onDone: () => void }) => {
  const toast = useToast();
  const [start, setStart] = useState(addDays(7));
  const [end, setEnd] = useState(addDays(7 + 180));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const type = rentalTypeOf(property.rental_type);

  const submit = async () => {
    setError(null);
    if (!start || !end) { setError('حدّد تاريخي البداية والنهاية'); return; }
    if (end <= start) { setError('تاريخ النهاية يجب أن يكون بعد تاريخ البداية'); return; }
    setBusy(true);
    try {
      await rentalsApi.requestCreate({ property_id: property.id, start_date: start, end_date: end, message: message.trim() || undefined });
      toast.success('تم إرسال طلبك للمالك. سنخبرك فور رده');
      onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      if (errorCode(err) === 'GENDER_REQUIRED') toast.warn('حدّد نوعك من الإعدادات ثم أعد المحاولة');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="طلب هذا السكن" size="md" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="accent" loading={busy} onClick={submit}>إرسال الطلب</Button></>}>
      <div className="space-y-5">
        <div className="rounded-2xl bg-brand-50 p-4">
          <p className="font-bold text-ink-900">{property.title}</p>
          <p className="mt-1 text-sm text-ink-600">{money(property.rent)} {type.per}</p>
        </div>
        {error && <p role="alert" className="rounded-xl bg-bad-50 px-4 py-3 text-sm font-semibold text-bad-700">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="تاريخ بداية السكن" htmlFor="rs"><Input id="rs" type="date" min={addDays(0)} value={start} onChange={(event) => setStart(event.target.value)} /></Field>
          <Field label="تاريخ نهاية السكن" htmlFor="re"><Input id="re" type="date" min={start} value={end} onChange={(event) => setEnd(event.target.value)} /></Field>
        </div>
        <p className="text-sm text-ink-500">المدة المطلوبة: من {dateAr(start)} إلى {dateAr(end)}. يمكن تمديدها لاحقًا باتفاق الطرفين.</p>
        <Field label="رسالة للمالك (اختياري)" hint="عرّف بنفسك وبجامعتك وبموعد سكنك المناسب."><Textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={500} /></Field>
        <p className="text-xs leading-6 text-ink-500">للمالك سبعة أيام للرد. عند موافقته يُسجَّل الإيجار في حسابك. الاتفاق على السداد يتم مباشرة بينكما ولا تتعامل المنصة في الأموال.</p>
      </div>
    </Modal>
  );
};
