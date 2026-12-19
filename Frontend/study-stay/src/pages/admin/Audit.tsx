import { useState } from 'react';
import { adminApi, type AuditRow } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Badge, PageHeader, Select } from '../../components/ui';
import { dateAr, timeAr } from '../../lib/format';

const ACTIONS: Record<string, string> = {
  approve_property: 'اعتماد عقار', reject_property: 'رفض عقار', delete_property: 'حذف عقار', suspend_user: 'تعليق مستخدم', activate_user: 'تفعيل مستخدم', delete_user: 'حذف مستخدم',
  hide_post: 'إخفاء منشور', show_post: 'إظهار منشور', delete_post: 'حذف منشور', read_conversation: 'قراءة محادثة', verification_verified: 'توثيق مالك', verification_rejected: 'رفض توثيق',
  verification_pending: 'إعادة التوثيق للانتظار', update_university: 'تعديل جامعة', report_dismiss: 'تجاهل بلاغ', report_remove_target: 'إزالة محتوى مبلّغ عنه', report_suspend_user: 'تعليق بعد بلاغ',
};

export default function AdminAudit() {
  const [type, setType] = useState('');
  const list = usePaged((page) => adminApi.auditLog({ target_type: type, page, limit: 20 }), [type]);
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="سجل الإجراءات" subtitle="كل قرار إداري مسجَّل هنا مع من اتخذه ولماذا." />
      <div className="mb-5 w-56"><Select aria-label="نوع الهدف" value={type} onChange={(event) => setType(event.target.value)}><option value="">كل الأنواع</option><option value="property">عقارات</option><option value="user">مستخدمون</option><option value="post">منشورات</option><option value="conversation">محادثات</option><option value="report">بلاغات</option><option value="university">جامعات</option></Select></div>
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد إجراءات مسجّلة"
        columns={[
          { header: 'الوقت', cell: (r: AuditRow) => <span className="whitespace-nowrap text-ink-600">{dateAr(r.created_at, false)} {timeAr(r.created_at)}</span> },
          { header: 'المشرف', cell: (r) => <span className="font-semibold text-ink-900">{r.admin_name ?? '—'}</span> },
          { header: 'الإجراء', cell: (r) => <Badge tone={r.action.includes('delete') || r.action.includes('suspend') || r.action.includes('reject') ? 'bad' : r.action === 'read_conversation' ? 'warn' : 'info'}>{ACTIONS[r.action] ?? r.action}</Badge> },
          { header: 'الهدف', cell: (r) => <span className="text-ink-600">{r.target_type} #{r.target_id ?? '—'}</span> },
          { header: 'السبب', cell: (r) => <span className="max-w-xs text-ink-700">{r.reason ?? '—'}</span> },
        ]} />
    </div>
  );
}
