import { useState } from 'react';
import { adminApi, type EmailRow } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Badge, PageHeader, Segmented } from '../../components/ui';
import { dateAr, timeAr } from '../../lib/format';

export default function AdminEmails() {
  const [status, setStatus] = useState('');
  const list = usePaged((page) => adminApi.emailQueue({ status, page, limit: 20 }), [status]);
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="طابور البريد" subtitle="رسائل البريد المجدولة والمرسلة وأخطاء الإرسال." />
      <Segmented className="mb-5" value={status} onChange={setStatus} options={[{ value: '', label: 'الكل' }, { value: 'pending', label: 'معلّقة' }, { value: 'sent', label: 'مرسلة' }, { value: 'failed', label: 'فاشلة' }]} />
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد رسائل"
        columns={[
          { header: 'المستلم', cell: (r: EmailRow) => <span dir="ltr" className="text-start font-semibold text-ink-800">{r.to_email}</span> },
          { header: 'القالب', cell: (r) => <span className="text-ink-600">{r.template}</span> },
          { header: 'الحالة', cell: (r) => <Badge tone={r.status === 'sent' ? 'ok' : r.status === 'failed' ? 'bad' : 'warn'}>{r.status === 'sent' ? 'أُرسلت' : r.status === 'failed' ? 'فشلت' : 'معلّقة'}</Badge> },
          { header: 'المحاولات', cell: (r) => r.attempts },
          { header: 'الخطأ', cell: (r) => <span className="max-w-xs text-xs text-bad-700">{r.last_error ?? ''}</span> },
          { header: 'الوقت', cell: (r) => <span className="whitespace-nowrap text-ink-500">{dateAr(r.created_at, false)} {timeAr(r.created_at)}</span> },
        ]} />
    </div>
  );
}
