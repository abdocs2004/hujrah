import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag } from 'lucide-react';
import { adminApi, type AdminReport } from '../../services/endpoints';
import { usePaged } from '../../components/admin/AdminKit';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Segmented, Skeleton, Pagination } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { REPORT_REASONS } from '../../lib/constants';
import { relativeTime } from '../../lib/format';

const TYPES: Record<string, string> = { post: 'منشور', property: 'عقار', user: 'مستخدم', review: 'تقييم' };

export default function AdminReports() {
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const [busy, setBusy] = useState<number | null>(null);
  const list = usePaged((page) => adminApi.reports({ status, page, limit: 12 }), [status]);
  const act = async (report: AdminReport, action: 'dismiss' | 'remove_target' | 'suspend_user') => {
    setBusy(report.id);
    try { await adminApi.reviewReport(report.id, action); toast.success('تم تنفيذ الإجراء'); list.reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(null); }
  };
  const target = (r: AdminReport) => {
    if (r.target_type === 'post') return <><p className="font-semibold text-ink-900">منشور</p><p className="mt-1 line-clamp-3 text-sm leading-7 text-ink-600">{r.post_description}</p>{r.post_id && <Link className="text-sm font-semibold text-brand-700" to={`/community/${r.post_id}`}>عرض</Link>}</>;
    if (r.target_type === 'property') return <><p className="font-semibold text-ink-900">{r.property_title}</p>{r.property_id && <Link className="text-sm font-semibold text-brand-700" to={`/properties/${r.property_id}`}>عرض العقار</Link>}</>;
    if (r.target_type === 'user') return <p className="font-semibold text-ink-900">الحساب: {r.reported_user_name}</p>;
    return <><p className="font-semibold text-ink-900">تقييم من {r.review_author_name} إلى {r.review_target_name}</p><p className="mt-1 text-sm leading-7 text-ink-600">«{r.review_comment ?? 'بدون تعليق'}» ({r.review_rating}/5)</p></>;
  };
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="البلاغات" subtitle="راجع المحتوى المبلَّغ عنه واتخذ القرار المناسب." />
      <Segmented className="mb-5" value={status} onChange={setStatus} options={[{ value: 'pending', label: 'معلّقة' }, { value: 'reviewed', label: 'تمت المراجعة' }, { value: 'dismissed', label: 'مُتجاهلة' }, { value: '', label: 'الكل' }]} />
      {list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : list.items === null ? <Skeleton className="h-44" /> : list.items.length === 0 ? <EmptyState icon={<Flag size={30} />} title="لا توجد بلاغات ✓" /> : (
        <>
          <ul className="space-y-4">{list.items.map((r) => (
            <li key={r.id}><Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Badge tone="bad">{TYPES[r.target_type] ?? r.target_type}</Badge><Badge tone="muted">{REPORT_REASONS.find((x) => x.value === r.reason)?.label ?? r.reason}</Badge></div><span className="text-xs text-ink-400">{r.reporter_name} · {relativeTime(r.created_at)}</span></div>
              <div className="mt-3 rounded-xl bg-ink-50 p-4">{target(r)}</div>
              {r.details && <p className="mt-3 text-sm leading-7 text-ink-600"><b>تفاصيل المبلِّغ:</b> {r.details}</p>}
              {r.status === 'pending' ? (
                <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="secondary" loading={busy === r.id} onClick={() => act(r, 'dismiss')}>تجاهل البلاغ</Button><Button size="sm" variant="dangerSoft" disabled={busy === r.id} onClick={() => act(r, 'remove_target')}>إزالة المحتوى</Button>{r.target_type !== 'user' && <Button size="sm" variant="danger" disabled={busy === r.id} onClick={() => act(r, 'suspend_user')}>تعليق صاحب المحتوى</Button>}{r.target_type === 'user' && <Button size="sm" variant="danger" disabled={busy === r.id} onClick={() => act(r, 'suspend_user')}>تعليق الحساب</Button>}</div>
              ) : <p className="mt-3 text-xs font-semibold text-ink-400">{r.status === 'dismissed' ? 'تم تجاهله' : 'تمت المراجعة'}</p>}
            </Card></li>))}</ul>
          <Pagination page={list.meta?.page ?? list.page} totalPages={list.meta?.totalPages ?? 1} onChange={list.setPage} />
        </>)}
    </div>
  );
}
