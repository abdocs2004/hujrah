import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { adminApi, type AdminUser } from '../../services/endpoints';
import { usePaged } from '../../components/admin/AdminKit';
import { Avatar, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Skeleton, Textarea } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { relativeTime } from '../../lib/format';

export default function AdminVerification() {
  const toast = useToast();
  const list = usePaged((page) => adminApi.users({ verification: 'requested', page, limit: 20 }), []);
  const [target, setTarget] = useState<{ user: AdminUser; decision: 'verified' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const open = (user: AdminUser, decision: 'verified' | 'rejected') => { setTarget({ user, decision }); setNote(''); };
  const submit = async () => {
    if (!target) return;
    if (target.decision === 'rejected' && note.trim().length < 5) { toast.warn('اكتب سبب الرفض ليصل للمالك'); return; }
    setBusy(true);
    try { await adminApi.decideVerification(target.user.id, target.decision, note.trim() || undefined); toast.success('تم حفظ القرار'); setTarget(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="طلبات التوثيق" subtitle="تواصل مع المالك هاتفيًا وتحقق من ملكيته أو إدارته للعقارات قبل منح الشارة." />
      {list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : list.items === null ? <Skeleton className="h-40" /> : list.items.length === 0 ? <EmptyState icon={<BadgeCheck size={30} />} title="لا توجد طلبات توثيق ✓" /> : (
        <ul className="space-y-4">{list.items.map((user) => (
          <li key={user.id}><Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-3.5"><Avatar name={user.name} size={52} /><div><p className="text-lg font-bold text-ink-900">{user.name}</p><p dir="ltr" className="text-start text-sm text-ink-500">{user.email} · {user.phone ?? 'بدون هاتف'}</p></div></div><span className="text-sm text-ink-400">{relativeTime(user.verification_requested_at)}</span></div>
            <p className="mt-4 rounded-xl bg-ink-50 p-4 leading-8 text-ink-800">{user.verification_note ?? 'لم يكتب ملاحظة'}</p>
            <div className="mt-4 flex gap-2"><Button onClick={() => open(user, 'verified')}>توثيق</Button><Button variant="dangerSoft" onClick={() => open(user, 'rejected')}>رفض</Button></div>
          </Card></li>))}</ul>)}
      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title={target?.decision === 'verified' ? 'توثيق المالك' : 'رفض طلب التوثيق'} size="sm" footer={<><Button variant="ghost" onClick={() => setTarget(null)}>تراجع</Button><Button loading={busy} variant={target?.decision === 'verified' ? 'primary' : 'danger'} onClick={submit}>تأكيد</Button></>}>
        <Field label={target?.decision === 'verified' ? 'ملاحظة داخلية (اختياري)' : 'سبب الرفض (يصل للمالك)'}><Textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} className="min-h-24" /></Field>
      </Modal>
    </div>
  );
}
