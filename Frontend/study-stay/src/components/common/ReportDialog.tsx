import { useState } from 'react';
import { Button, Field, Modal, Select, Textarea } from '../ui';
import { REPORT_REASONS } from '../../lib/constants';
import { reportsApi } from '../../services/endpoints';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';

interface Props {
  open: boolean; onClose: () => void; title?: string;
  target: { type: 'post' | 'property' | 'user' | 'review'; id: number; reviewType?: 'legacy' | 'rental' };
}
export const ReportDialog = ({ open, onClose, target, title = 'إبلاغ للإدارة' }: Props) => {
  const toast = useToast();
  const [reason, setReason] = useState('spam');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await reportsApi.create({ target_type: target.type, target_id: target.id, reason, details: details.trim() || undefined, review_type: target.reviewType });
      toast.success('وصل بلاغك للإدارة وسنراجعه قريبًا. شكرًا لحرصك');
      setDetails('');
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button variant="danger" loading={busy} onClick={submit}>إرسال البلاغ</Button></>}>
      <div className="space-y-4">
        <Field label="سبب البلاغ"><Select value={reason} onChange={(event) => setReason(event.target.value)}>{REPORT_REASONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></Field>
        <Field label="تفاصيل إضافية (اختياري)" hint="كلما كانت التفاصيل أوضح، كانت المراجعة أسرع."><Textarea value={details} onChange={(event) => setDetails(event.target.value)} maxLength={500} /></Field>
      </div>
    </Modal>
  );
};
