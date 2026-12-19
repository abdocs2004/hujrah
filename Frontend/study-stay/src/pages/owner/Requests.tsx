import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarRange, Check, ClipboardList, GraduationCap, MessageSquare, X } from 'lucide-react';
import { rentalsApi, chatApi } from '../../services/endpoints';
import type { RentalRequest } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Avatar, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Segmented, Skeleton, Stars, Textarea } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { dateAr, money, relativeTime } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { errorMessage } from '../../lib/errors';

export default function OwnerRequests() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'pending' | 'approved' | 'declined'>('pending');
  const [items, setItems] = useState<RentalRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<{ request: RentalRequest; approve: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [rent, setRent] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { try { setItems(await rentalsApi.incomingRequests({ status })); setError(null); } catch (err) { setError(errorMessage(err)); setItems([]); } }, [status]);
  useEffect(() => { setItems(null); void load(); }, [load]);

  const open = (request: RentalRequest, approve: boolean) => { setTarget({ request, approve }); setReason(''); setRent(String(Number(request.rent))); };
  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await rentalsApi.respondRequest(target.request.id, { approve: target.approve, reason: reason.trim() || undefined, rent_amount: target.approve ? Number(rent) || undefined : undefined });
      toast.success(target.approve ? 'تمت الموافقة وسُجّل الإيجار' : 'تم رفض الطلب');
      setTarget(null); await load();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const chat = async (request: RentalRequest) => {
    if (!user || !request.student_id) return;
    try { const conv = await chatApi.start({ user1_id: user.id, user2_id: request.student_id, property_id: request.property_id }); navigate(`/messages/${conv.id}`); } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <div>
      <PageHeader title="طلبات الإيجار" subtitle="طلبات الطلاب على عقاراتك. للطلب سبعة أيام ثم ينتهي تلقائيًا." />
      <Segmented className="mb-6" value={status} onChange={setStatus} options={[{ value: 'pending', label: 'بانتظار ردك' }, { value: 'approved', label: 'تمت الموافقة' }, { value: 'declined', label: 'مرفوضة' }]} />
      {items === null ? <div className="space-y-4">{[1, 2].map((n) => <Skeleton key={n} className="h-44" />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
        : items.length === 0 ? <EmptyState icon={<ClipboardList size={30} />} title={status === 'pending' ? 'لا توجد طلبات جديدة' : 'لا توجد طلبات في هذا التصنيف'} text="عندما يطلب طالب أحد عقاراتك سيظهر هنا وتصلك رسالة بذلك." />
        : <ul className="space-y-4">{items.map((request) => (
          <li key={request.id}><Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5"><Avatar name={request.student_name} src={request.student_image} size={52} />
                <div><Link to={`/users/${request.student_id}`} className="text-lg font-bold text-ink-900 hover:text-brand-700">{request.student_name}</Link>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-500">{request.student_university && <span className="inline-flex items-center gap-1"><GraduationCap size={14} />{request.student_university}</span>}{request.student_gender && <span>{request.student_gender === 'male' ? 'ذكر' : 'أنثى'}</span>}{Number(request.student_reviews) > 0 && <Stars value={Number(request.student_rating)} size={13} showValue count={Number(request.student_reviews)} />}</p></div></div>
              <StatusBadge kind="request" value={request.status} />
            </div>
            <div className="mt-4 rounded-2xl bg-ink-50 p-4 text-[15px]">
              <p className="font-bold text-ink-900"><Link to={`/properties/${request.property_id}`} className="hover:text-brand-700">{request.property_title}</Link> <span className="text-sm font-medium text-ink-500">· {rentalTypeOf(request.rental_type).title} · {money(request.rent)}</span></p>
              <p className="mt-1.5 flex items-center gap-2 text-ink-600"><CalendarRange size={16} />من {dateAr(request.start_date)} إلى {dateAr(request.end_date)} <span className="text-ink-400">· {relativeTime(request.created_at)}</span></p>
              {request.message && <p className="mt-3 border-s-4 border-brand-200 ps-3 leading-8 text-ink-700">{request.message}</p>}
              {request.student_bio && <p className="mt-3 text-sm leading-7 text-ink-500">نبذة: {request.student_bio}</p>}
              {request.decline_reason && <p className="mt-3 text-sm text-bad-700">سبب الرفض: {request.decline_reason}</p>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {request.status === 'pending' && (<><Button onClick={() => open(request, true)}><Check size={17} />موافقة</Button><Button variant="dangerSoft" onClick={() => open(request, false)}><X size={17} />رفض</Button></>)}
              <Button variant="secondary" onClick={() => chat(request)}><MessageSquare size={16} />مراسلة الطالب</Button>
              {request.rental_id && <Link to={`/rentals/${request.rental_id}`} className="inline-flex h-11 items-center rounded-xl bg-brand-50 px-5 font-semibold text-brand-800 hover:bg-brand-100">فتح الإيجار</Link>}
            </div>
          </Card></li>))}</ul>}

      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title={target?.approve ? 'الموافقة على الطلب' : 'رفض الطلب'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>تراجع</Button><Button variant={target?.approve ? 'primary' : 'danger'} loading={busy} onClick={submit}>{target?.approve ? 'تأكيد الموافقة' : 'تأكيد الرفض'}</Button></>}>
        {target?.approve ? (<div className="space-y-4"><p className="leading-7 text-ink-600">سيُسجَّل إيجار ساري للطالب «{target.request.student_name}» من {dateAr(target.request.start_date)} إلى {dateAr(target.request.end_date)}، وتُرفض الطلبات الأخرى تلقائيًا إن اكتملت الأماكن.</p><Field label="الإيجار الشهري المتفق عليه (ج.م)"><Input type="number" min={0} value={rent} onChange={(event) => setRent(event.target.value)} /></Field></div>)
          : (<Field label="سبب الرفض (اختياري)" hint="يظهر للطالب."><Textarea value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} className="min-h-24" /></Field>)}
      </Modal>
    </div>
  );
}
