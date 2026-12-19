import { useState } from 'react';
import { BadgeCheck, Ban, CheckCircle2, Trash2 } from 'lucide-react';
import { adminApi, type AdminUser } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Avatar, Badge, Button, ConfirmDialog, Detail, Input, Modal, PageHeader, Segmented, Select } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { useDebounced } from '../../lib/useAsync';
import { errorMessage } from '../../lib/errors';
import { dateAr, num } from '../../lib/format';

export default function AdminUsers() {
  const toast = useToast();
  const [role, setRole] = useState('');
  const [view, setView] = useState<'all' | 'suspended'>('all');
  const [text, setText] = useState('');
  const search = useDebounced(text, 400);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [suspend, setSuspend] = useState<AdminUser | null>(null);
  const [remove, setRemove] = useState<AdminUser | null>(null);
  const list = usePaged((page) => adminApi.users({ role, search, suspended: view === 'suspended' ? '1' : '', page, limit: 15 }), [role, search, view]);

  const activate = async (user: AdminUser) => { try { await adminApi.activate(user.id); toast.success('تم تفعيل الحساب'); setSelected(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } };
  const roleLabel = (value: string) => (value === 'owner' ? 'مالك' : value === 'admin' ? 'إدارة' : 'طالب');

  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="المستخدمون" subtitle="ابحث عن الحسابات وراجع بياناتها وعلّقها أو فعّلها." />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented value={view} onChange={setView} options={[{ value: 'all', label: 'كل الحسابات' }, { value: 'suspended', label: 'المعلّقة' }]} />
        <div className="w-44"><Select aria-label="الدور" value={role} onChange={(event) => setRole(event.target.value)}><option value="">كل الأدوار</option><option value="student">طلاب</option><option value="owner">ملاك</option><option value="admin">إدارة</option></Select></div>
        <div className="w-64"><Input placeholder="بحث بالاسم أو البريد…" value={text} onChange={(event) => setText(event.target.value)} /></div>
      </div>
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد حسابات مطابقة"
        columns={[
          { header: 'المستخدم', cell: (u: AdminUser) => (<button type="button" onClick={() => setSelected(u)} className="flex items-center gap-3 text-start"><Avatar name={u.name} size={38} /><span><span className="flex items-center gap-1.5 font-bold text-ink-900">{u.name}{u.verification_status === 'verified' && <BadgeCheck size={15} className="text-brand-600" />}</span><span dir="ltr" className="block text-start text-xs text-ink-500">{u.email}</span></span></button>) },
          { header: 'الدور', cell: (u) => <Badge tone={u.role === 'admin' ? 'brand' : u.role === 'owner' ? 'info' : 'muted'}>{roleLabel(u.role)}</Badge> },
          { header: 'الجامعة / الهاتف', cell: (u) => <span className="text-ink-600">{u.university ?? '—'}<span dir="ltr" className="block text-start text-xs text-ink-400">{u.phone ?? ''}</span></span> },
          { header: 'الحالة', cell: (u) => (<div className="flex flex-wrap gap-1.5">{Boolean(u.is_suspended) && <Badge tone="bad">معلّق</Badge>}<Badge tone={u.email_verified ? 'ok' : 'warn'}>{u.email_verified ? 'بريد مفعّل' : 'بريد غير مفعّل'}</Badge></div>) },
          { header: 'الانضمام', cell: (u) => <span className="whitespace-nowrap text-ink-500">{dateAr(u.created_at, false)}</span> },
          { header: '', cell: (u) => (u.role === 'admin' ? null : (<div className="flex gap-1.5">{u.is_suspended ? <Button size="sm" variant="secondary" onClick={() => activate(u)}><CheckCircle2 size={15} />تفعيل</Button> : <Button size="sm" variant="dangerSoft" onClick={() => setSuspend(u)}><Ban size={15} />تعليق</Button>}</div>)) },
        ]} />

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name ?? ''} size="md"
        footer={selected && selected.role !== 'admin' && (<><Button variant="dangerSoft" onClick={() => setRemove(selected)}><Trash2 size={16} />حذف الحساب</Button></>)}>
        {selected && (<div className="space-y-5">
          <div className="flex items-center gap-4"><Avatar name={selected.name} size={64} /><div><p className="text-lg font-bold">{selected.name}</p><p dir="ltr" className="text-start text-ink-500">{selected.email}</p></div></div>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="الدور">{roleLabel(selected.role)}</Detail><Detail label="الهاتف"><span dir="ltr">{selected.phone ?? '—'}</span></Detail>
            <Detail label="الجامعة">{selected.university ?? '—'}</Detail><Detail label="انضم في">{dateAr(selected.created_at)}</Detail>
            <Detail label="التوثيق">{selected.verification_status === 'verified' ? 'موثّق' : selected.verification_requested_at ? 'طلب قيد المراجعة' : 'غير موثّق'}</Detail>
            <Detail label="عدد العقارات / المنشورات / الإيجارات">{num(selected.properties ?? 0)} / {num(selected.posts ?? 0)} / {num(selected.rentals ?? 0)}</Detail>
            <Detail label="بلاغات ضد الحساب">{num(selected.reports_against ?? 0)}</Detail>
          </dl>
          {Boolean(selected.is_suspended) && <p className="rounded-xl bg-bad-50 p-3 text-sm text-bad-700">معلّق. السبب: {selected.suspension_reason ?? '—'}</p>}
          {selected.bio && <p className="rounded-xl bg-ink-50 p-3 text-sm leading-7 text-ink-700">{selected.bio}</p>}
        </div>)}
      </Modal>
      <ConfirmDialog open={Boolean(suspend)} onClose={() => setSuspend(null)} title={`تعليق حساب ${suspend?.name ?? ''}`} danger confirmLabel="تعليق الحساب" reasonLabel="سبب التعليق (يصل للمستخدم)" reasonRequired
        onConfirm={async (reason) => { if (!suspend) return; try { await adminApi.suspend(suspend.id, reason); toast.success('تم تعليق الحساب'); setSuspend(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } }} />
      <ConfirmDialog open={Boolean(remove)} onClose={() => setRemove(null)} title="حذف الحساب" danger confirmLabel="حذف نهائي" message="تُمسح البيانات الشخصية والمنشورات، ويُخفى الاسم من السجلات المرتبطة. لا يمكن الحذف أثناء وجود إيجار ساري."
        onConfirm={async () => { if (!remove) return; try { await adminApi.removeUser(remove.id); toast.success('تم حذف الحساب'); setRemove(null); setSelected(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } }} />
    </div>
  );
}
