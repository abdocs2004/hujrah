import { useState } from 'react';
import { adminApi, type AdminRental } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Badge, PageHeader, Segmented } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { dateAr, money } from '../../lib/format';

export default function AdminRentals() {
  const [status, setStatus] = useState('');
  const list = usePaged((page) => adminApi.rentals({ status, page, limit: 15 }), [status]);
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="الإيجارات" subtitle="عرض للقراءة فقط لمتابعة الإيجارات ومعالجة الشكاوى." />
      <Segmented className="mb-5" value={status} onChange={setStatus} options={[{ value: '', label: 'الكل' }, { value: 'active', label: 'سارية' }, { value: 'pending', label: 'معلّقة' }, { value: 'ended', label: 'منتهية' }, { value: 'cancelled', label: 'ملغاة' }]} />
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد إيجارات"
        columns={[
          { header: 'العقار', cell: (r: AdminRental) => <span className="font-bold text-ink-900">{r.property_title}</span> },
          { header: 'المالك', cell: (r) => r.owner_name },
          { header: 'المستأجر', cell: (r) => <span>{r.students ?? '—'}{r.source === 'external' && <Badge tone="muted" className="ms-2">خارجي</Badge>}</span> },
          { header: 'الفترة', cell: (r) => <span className="whitespace-nowrap text-ink-600">{dateAr(r.start_date, false)} ← {r.end_date ? dateAr(r.end_date, false) : 'مفتوح'}</span> },
          { header: 'الإيجار', cell: (r) => (r.rent_amount ? money(r.rent_amount) : '—') },
          { header: 'الحالة', cell: (r) => <div><StatusBadge kind="rental" value={r.status} />{r.end_reason && <p className="mt-1 max-w-[200px] text-xs text-ink-500">سبب الإنهاء المبكر: {r.end_reason}</p>}</div> },
        ]} />
    </div>
  );
}
