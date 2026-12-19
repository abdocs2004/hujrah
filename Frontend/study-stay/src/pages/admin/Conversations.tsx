import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { adminApi, type AdminConversation } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Alert, Button, Field, Input, Modal, PageHeader, Textarea } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { useDebounced } from '../../lib/useAsync';
import { errorMessage } from '../../lib/errors';
import { dateAr, timeAr, num } from '../../lib/format';

export default function AdminConversations() {
  const toast = useToast();
  const [text, setText] = useState('');
  const search = useDebounced(text, 400);
  const list = usePaged((page) => adminApi.conversations({ search, page, limit: 15 }), [search]);
  const [target, setTarget] = useState<AdminConversation | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Awaited<ReturnType<typeof adminApi.conversationMessages>> | null>(null);

  const open = async () => {
    if (!target) return;
    setBusy(true);
    try { setMessages(await adminApi.conversationMessages(target.id, reason.trim())); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const close = () => { setTarget(null); setMessages(null); setReason(''); };

  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="مراجعة المحادثات" subtitle="إجراء استثنائي للتحقيق في البلاغات فقط." />
      <div className="mb-5"><Alert tone="warn" title="الخصوصية أولًا">فتح أي محادثة يتطلب كتابة سبب، ويُسجَّل (اسمك والسبب والوقت) في سجل الإجراءات. لا تفتح المحادثات دون بلاغ أو مبرر واضح.</Alert></div>
      <div className="mb-5 w-72"><Input placeholder="بحث باسم أحد الطرفين…" value={text} onChange={(event) => setText(event.target.value)} /></div>
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد محادثات"
        columns={[
          { header: 'الطرفان', cell: (c: AdminConversation) => <span className="font-bold text-ink-900">{c.user1_name} ⇄ {c.user2_name}</span> },
          { header: 'السياق', cell: (c) => <span className="text-ink-600">{c.property_title ?? 'منشور أو مباشر'}</span> },
          { header: 'الرسائل', cell: (c) => num(c.message_count) },
          { header: 'بدأت', cell: (c) => <span className="text-ink-500">{dateAr(c.created_at, false)}</span> },
          { header: '', cell: (c) => <Button size="sm" variant="secondary" onClick={() => setTarget(c)}><ShieldAlert size={15} />فتح بسبب</Button> },
        ]} />
      <Modal open={Boolean(target)} onClose={close} title={messages ? `${target?.user1_name} ⇄ ${target?.user2_name}` : 'سبب الاطلاع على المحادثة'} size={messages ? 'lg' : 'sm'}
        footer={!messages ? <><Button variant="ghost" onClick={close}>إلغاء</Button><Button loading={busy} disabled={reason.trim().length < 8} onClick={open}>فتح المحادثة</Button></> : <Button onClick={close}>إغلاق</Button>}>
        {!messages ? (<Field label="لماذا تحتاج الاطلاع على هذه المحادثة؟" required hint="مثال: بلاغ رقم ١٢ عن اشتباه احتيال. ٨ أحرف على الأقل."><Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></Field>)
          : messages.length === 0 ? <p className="text-ink-500">لا توجد رسائل.</p> : (
            <ul className="space-y-2.5">{messages.map((m) => (<li key={m.id} className="rounded-xl bg-ink-50 p-3.5"><p className="flex justify-between text-xs text-ink-500"><b className="text-ink-800">{m.sender_name}</b><span>{dateAr(m.created_at, false)} {timeAr(m.created_at)}</span></p><p className="mt-1 whitespace-pre-wrap leading-7 text-ink-800">{m.message}</p></li>))}</ul>)}
      </Modal>
    </div>
  );
}
