import { useState } from 'react';
import { adminApi, type AdminReview } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Badge, Button, ConfirmDialog, PageHeader, Segmented, Stars } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { relativeTime } from '../../lib/format';

export default function AdminReviews() {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [target, setTarget] = useState<AdminReview | null>(null);
  const list = usePaged((page) => adminApi.reviews({ status, page, limit: 15 }), [status]);
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="التقييمات" subtitle="التقييمات المخفية تنتظر طرفي الإيجار، والمزالة لا تظهر لأحد." />
      <Segmented className="mb-5" value={status} onChange={setStatus} options={[{ value: '', label: 'الكل' }, { value: 'visible', label: 'ظاهرة' }, { value: 'hidden', label: 'مخفية' }, { value: 'removed', label: 'مزالة' }]} />
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد تقييمات"
        columns={[
          { header: 'من ← إلى', cell: (r: AdminReview) => <span className="font-semibold text-ink-900">{r.reviewer_name} ← {r.reviewee_name}</span> },
          { header: 'التقييم', cell: (r) => <div className="max-w-sm"><Stars value={r.rating} size={14} />{r.comment && <p className="mt-1 leading-7 text-ink-700">{r.comment}</p>}</div> },
          { header: 'النوع', cell: (r) => <Badge tone="muted">{r.review_type === 'legacy' ? 'قديم' : 'إيجار'}</Badge> },
          { header: 'الحالة', cell: (r) => <Badge tone={r.status === 'visible' ? 'ok' : r.status === 'removed' ? 'bad' : 'warn'}>{r.status === 'visible' ? 'ظاهر' : r.status === 'removed' ? 'مُزال' : 'مخفي'}</Badge> },
          { header: 'منذ', cell: (r) => <span className="text-ink-500">{relativeTime(r.created_at)}</span> },
          { header: '', cell: (r) => (r.status === 'removed' ? null : <Button size="sm" variant="dangerSoft" onClick={() => setTarget(r)}>إزالة</Button>) },
        ]} />
      <ConfirmDialog open={Boolean(target)} onClose={() => setTarget(null)} danger title="إزالة التقييم" confirmLabel="إزالة" message="سيختفي التقييم من الملفات العامة ويُخطر الأطراف." onConfirm={async () => { if (!target) return; try { await adminApi.removeReview(String(target.id), target.review_type); toast.success('تمت إزالة التقييم'); setTarget(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } }} />
    </div>
  );
}
