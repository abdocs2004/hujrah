import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Eye, Heart, KeyRound, Pause, Pencil, Play, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import { propertiesApi, rentalsApi } from '../../services/endpoints';
import type { Property } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, LinkButton, Modal, PageHeader, Segmented, Skeleton } from '../../components/ui';
import { PropertyPlaceholder } from '../../components/illustrations/Placeholder';
import { useToast } from '../../context/ToastContext';
import { distanceLabel, money, num, dateAr, addDays } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { imageUrl } from '../../lib/imageUrl';
import { errorMessage } from '../../lib/errors';

type Tab = 'all' | 'live' | 'pending' | 'action' | 'paused';

export default function OwnerProperties() {
  const toast = useToast();
  const [items, setItems] = useState<Property[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [deleting, setDeleting] = useState<Property | null>(null);
  const [external, setExternal] = useState<Property | null>(null);
  const [units, setUnits] = useState('1');
  const [endDate, setEndDate] = useState(addDays(180));
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => { try { setItems(await propertiesApi.mine()); setError(null); } catch (err) { setError(errorMessage(err)); setItems([]); } }, []);
  useEffect(() => { void load(); }, [load]);

  const needsAction = (p: Property) => p.availability_status === 'needs_update' || p.approval_status === 'rejected';
  const counts = useMemo(() => ({
    live: items?.filter((p) => p.approval_status === 'approved' && ['available', 'rented'].includes(p.availability_status)).length ?? 0,
    pending: items?.filter((p) => p.approval_status === 'pending').length ?? 0,
    action: items?.filter(needsAction).length ?? 0,
    paused: items?.filter((p) => p.availability_status === 'paused').length ?? 0,
  }), [items]);
  const shown = (items ?? []).filter((p) => tab === 'all' ? true : tab === 'live' ? p.approval_status === 'approved' && ['available', 'rented'].includes(p.availability_status) : tab === 'pending' ? p.approval_status === 'pending' : tab === 'action' ? needsAction(p) : p.availability_status === 'paused');

  const run = async (id: number, fn: () => Promise<unknown>, success: string) => {
    setBusy(id);
    try { await fn(); toast.success(success); await load(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(null); }
  };
  const remove = async () => {
    if (!deleting) return;
    try { const result = await propertiesApi.remove(deleting.id); toast.success(result.mode === 'archived' ? 'تم حذف الإعلان وحفظ سجل إيجاراته' : 'تم حذف العقار'); setDeleting(null); await load(); } catch (err) { toast.error(errorMessage(err)); setDeleting(null); }
  };

  return (
    <div>
      <PageHeader title="عقاراتي" subtitle="أضف عقاراتك وتابع مراجعتها وأماكنها المتاحة وطلبات الإيجار عليها." actions={<LinkButton to="/owner/properties/new" variant="accent"><Plus size={18} />إضافة عقار</LinkButton>} />
      <Segmented className="mb-6" value={tab} onChange={setTab} options={[{ value: 'all', label: 'الكل' }, { value: 'live', label: 'ظاهرة للطلاب', count: 0 }, { value: 'pending', label: 'قيد المراجعة', count: counts.pending }, { value: 'action', label: 'تحتاج إجراءً', count: counts.action }, { value: 'paused', label: 'متوقفة' }]} />

      {items === null ? <div className="space-y-4">{[1, 2].map((n) => <Skeleton key={n} className="h-52" />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
        : shown.length === 0 ? <EmptyState icon={<Building2 size={30} />} title={items.length === 0 ? 'لم تضف عقارات بعد' : 'لا توجد عقارات في هذا التصنيف'} text={items.length === 0 ? 'أضف أول عقار ليراه آلاف الطلاب القريبين من الجامعات.' : undefined} action={items.length === 0 ? <LinkButton to="/owner/properties/new"><Plus size={17} />إضافة عقار</LinkButton> : undefined} />
        : (
          <ul className="space-y-5">
            {shown.map((p) => {
              const type = rentalTypeOf(p.rental_type);
              const republish = p.availability_status === 'needs_update' || (p.approval_status === 'rejected' && Number(p.republish_count) > 0);
              const live = p.approval_status === 'approved' && ['available', 'rented'].includes(p.availability_status);
              const externalRentals = (p.current_rentals ?? []).filter((r) => r.source === 'external');
              return (
                <li key={p.id}><Card className="overflow-hidden">
                  <div className="flex flex-col sm:flex-row">
                    <Link to={`/properties/${p.id}`} className="aspect-[16/9] shrink-0 bg-ink-100 sm:aspect-auto sm:w-60">{p.main_image ? <img src={imageUrl(p.main_image)} alt="" loading="lazy" className="size-full object-cover" /> : <PropertyPlaceholder className="size-full object-cover" />}</Link>
                    <div className="flex-1 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div><Link to={`/properties/${p.id}`} className="text-xl font-bold text-ink-900 hover:text-brand-700">{p.title}</Link><p className="mt-0.5 text-sm text-ink-500">{p.city} · {type.title}{p.university_name && ` · ${distanceLabel(p.distance_km) ?? ''} من ${p.university_name}`}</p></div>
                        <div className="flex flex-wrap gap-1.5"><StatusBadge kind="property" value={p.approval_status} />{p.approval_status === 'approved' && <StatusBadge kind="property" value={p.availability_status} />}</div>
                      </div>
                      <p className="mt-3 text-lg font-bold text-brand-800">{money(p.rent)} <span className="text-sm font-medium text-ink-500">{type.per}</span></p>
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-600">
                        <span className="inline-flex items-center gap-1.5"><Eye size={15} />{num(p.views ?? 0)} مشاهدة</span>
                        <span className="inline-flex items-center gap-1.5"><Heart size={15} />{num(p.favorites_count ?? 0)} حفظ</span>
                        {p.rental_type !== 'whole' && <span className="inline-flex items-center gap-1.5 font-semibold text-ok-700"><Users size={15} />{num(p.available_units)} / {num(p.total_units)} متاح</span>}
                        {Number(p.pending_requests) > 0 && <Link to="/owner/requests" className="inline-flex items-center gap-1.5 font-bold text-sand-700"><KeyRound size={15} />{num(p.pending_requests)} طلب إيجار جديد</Link>}
                      </div>
                      {p.approval_status === 'pending' && <div className="mt-3"><Badge tone="warn">{p.edit_resubmitted_at ? 'تعديلاتك قيد المراجعة، والعقار مخفي مؤقتًا' : 'بانتظار مراجعة الإدارة'}</Badge></div>}
                      {p.approval_status === 'rejected' && <div className="mt-3"><Alert tone="bad" title="تم رفض العقار">{p.rejection_reason}</Alert></div>}
                      {p.availability_status === 'needs_update' && p.approval_status === 'approved' && <div className="mt-3"><Alert tone="warn" title="انتهى آخر إيجار">العقار مخفي عن البحث. حدّث بياناته وارفع صورًا جديدة وأعد نشره.</Alert></div>}
                      {(p.current_rentals?.length ?? 0) > 0 && (<ul className="mt-3 space-y-1.5">{p.current_rentals?.map((r) => (<li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink-50 px-3.5 py-2 text-sm"><span className="font-semibold text-ink-800">{r.student_name ?? 'مستأجر خارج المنصة'}{r.source === 'external' && <Badge tone="muted" className="ms-2">خارجي</Badge>}</span><span className="text-ink-500">{r.end_date ? `حتى ${dateAr(r.end_date)}` : 'مفتوح'}</span>{r.source === 'external' ? <Button size="sm" variant="secondary" onClick={() => run(p.id, () => rentalsApi.endExternal(r.id), 'تم إنهاء الإيجار')}>إنهاء</Button> : <Link className="font-semibold text-brand-700 hover:underline" to={`/rentals/${r.id}`}>عرض</Link>}</li>))}</ul>)}
                      {externalRentals.length === 0 && null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3">
                    {republish ? <LinkButton to={`/owner/properties/${p.id}/edit`} size="sm" variant="accent"><RefreshCw size={15} />تحديث وإعادة النشر</LinkButton> : <LinkButton to={`/owner/properties/${p.id}/edit`} size="sm" variant="secondary"><Pencil size={15} />تعديل</LinkButton>}
                    {live && p.availability_status === 'available' && <Link to={`/rentals?propertyId=${p.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-50 px-3.5 text-sm font-semibold text-brand-800 hover:bg-brand-100"><KeyRound size={15} />تسجيل إيجار</Link>}
                    {live && p.availability_status === 'available' && <Button size="sm" variant="secondary" onClick={() => { setExternal(p); setUnits('1'); }}>تم تأجيره خارج المنصة</Button>}
                    {p.approval_status === 'approved' && ['available', 'rented'].includes(p.availability_status) && <Button size="sm" variant="secondary" loading={busy === p.id} onClick={() => run(p.id, () => propertiesApi.pause(p.id), 'تم إيقاف الإعلان مؤقتًا')}><Pause size={15} />إيقاف مؤقت</Button>}
                    {p.availability_status === 'paused' && <Button size="sm" variant="primary" loading={busy === p.id} onClick={() => run(p.id, () => propertiesApi.resume(p.id), 'تم استئناف الإعلان')}><Play size={15} />استئناف</Button>}
                    <Button size="sm" variant="dangerSoft" className="ms-auto" onClick={() => setDeleting(p)}><Trash2 size={15} />حذف</Button>
                  </div>
                </Card></li>
              );
            })}
          </ul>
        )}

      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={remove} danger confirmLabel="حذف الإعلان" title="حذف العقار"
        message={<>هل تريد حذف «{deleting?.title}»؟ إذا كان له سجل إيجارات سيُخفى الإعلان ويُحفظ السجل، وإلا سيُحذف نهائيًا مع صوره. لا يمكن الحذف أثناء وجود إيجار سارٍ أو معلق.</>} />
      <Modal open={Boolean(external)} onClose={() => setExternal(null)} title="تسجيل تأجير خارج المنصة" size="sm"
        footer={<><Button variant="ghost" onClick={() => setExternal(null)}>إلغاء</Button><Button onClick={async () => { if (!external) return; await run(external.id, () => propertiesApi.rentExternal(external.id, external.rental_type === 'whole' ? external.total_units : Number(units), endDate || undefined), 'تم تسجيل التأجير'); setExternal(null); }}>تسجيل</Button></>}>
        <p className="mb-4 text-sm leading-7 text-ink-600">إذا أجّرت عقارك لشخص خارج المنصة، سجّل ذلك ليختفي من البحث أو تقل أماكنه المتاحة.</p>
        <div className="space-y-4">
          {external && external.rental_type !== 'whole' && <Field label={`عدد ${external.rental_type === 'per_bed' ? 'الأسرّة' : 'الغرف'} المؤجرة`}><Input type="number" min={1} max={external.available_units} value={units} onChange={(event) => setUnits(event.target.value)} /></Field>}
          <Field label="تاريخ انتهاء الإيجار (اختياري)"><Input type="date" min={addDays(1)} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
