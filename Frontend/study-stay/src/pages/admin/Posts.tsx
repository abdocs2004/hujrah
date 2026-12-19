import { useState } from 'react';
import { adminApi, type AdminPost } from '../../services/endpoints';
import { DataTable, usePaged } from '../../components/admin/AdminKit';
import { Badge, Button, ConfirmDialog, Input, PageHeader, Segmented } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { useDebounced } from '../../lib/useAsync';
import { errorMessage } from '../../lib/errors';
import { dateAr, money, num } from '../../lib/format';

export default function AdminPosts() {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [text, setText] = useState('');
  const search = useDebounced(text, 400);
  const [hide, setHide] = useState<AdminPost | null>(null);
  const [remove, setRemove] = useState<AdminPost | null>(null);
  const list = usePaged((page) => adminApi.posts({ status, search, page, limit: 15 }), [status, search]);
  const show = async (post: AdminPost) => { try { await adminApi.showPost(post.id); toast.success('تم إظهار المنشور'); list.reload(); } catch (err) { toast.error(errorMessage(err)); } };
  return (
    <div>
      <PageHeader eyebrow="الإدارة" title="منشورات المجتمع" />
      <div className="mb-5 flex flex-wrap items-center gap-3"><Segmented value={status} onChange={setStatus} options={[{ value: '', label: 'الكل' }, { value: 'active', label: 'نشطة' }, { value: 'hidden', label: 'مخفية' }, { value: 'closed', label: 'مغلقة' }]} /><div className="w-64"><Input placeholder="بحث…" value={text} onChange={(event) => setText(event.target.value)} /></div></div>
      <DataTable rows={list.items} meta={list.meta} page={list.page} onPage={list.setPage} error={list.error} onRetry={list.reload} emptyTitle="لا توجد منشورات"
        columns={[
          { header: 'الطالب', cell: (p: AdminPost) => <span className="font-bold text-ink-900">{p.student_name}<span className="block text-xs font-normal text-ink-500">{p.university ?? '—'}</span></span> },
          { header: 'المنشور', cell: (p) => <div className="max-w-sm"><Badge tone={p.post_type === 'have_room' ? 'ok' : 'info'}>{p.post_type === 'have_room' ? 'عنده سكن' : 'يبحث عن سكن'}</Badge><p className="mt-1.5 line-clamp-2 leading-7 text-ink-700">{p.description}</p></div> },
          { header: 'التفاصيل', cell: (p) => <span className="whitespace-nowrap text-ink-600">{money(p.budget)} · {p.post_type === 'have_room' ? `${num(p.spots_available ?? 0)} أماكن` : `مجموعة ${num(p.group_size)}`}</span> },
          { header: 'الحالة', cell: (p) => <Badge tone={p.status === 'active' ? 'ok' : p.status === 'hidden' ? 'bad' : 'muted'}>{p.status === 'active' ? 'نشط' : p.status === 'hidden' ? 'مخفي' : 'مغلق'}</Badge> },
          { header: 'التاريخ', cell: (p) => <span className="whitespace-nowrap text-ink-500">{dateAr(p.created_at, false)}</span> },
          { header: '', cell: (p) => (<div className="flex gap-1.5">{p.status === 'hidden' ? <Button size="sm" variant="secondary" onClick={() => show(p)}>إظهار</Button> : <Button size="sm" variant="secondary" onClick={() => setHide(p)}>إخفاء</Button>}<Button size="sm" variant="dangerSoft" onClick={() => setRemove(p)}>حذف</Button></div>) },
        ]} />
      <ConfirmDialog open={Boolean(hide)} onClose={() => setHide(null)} title="إخفاء المنشور" confirmLabel="إخفاء" reasonLabel="السبب (يصل للطالب)" reasonRequired onConfirm={async (reason) => { if (!hide) return; try { await adminApi.hidePost(hide.id, reason); toast.success('تم إخفاء المنشور'); setHide(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } }} />
      <ConfirmDialog open={Boolean(remove)} onClose={() => setRemove(null)} title="حذف المنشور" danger confirmLabel="حذف" reasonLabel="السبب (يصل للطالب)" reasonRequired onConfirm={async (reason) => { if (!remove) return; try { await adminApi.removePost(remove.id, reason); toast.success('تم حذف المنشور'); setRemove(null); list.reload(); } catch (err) { toast.error(errorMessage(err)); } }} />
    </div>
  );
}
