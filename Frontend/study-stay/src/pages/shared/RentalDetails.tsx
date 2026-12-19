import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, CalendarClock, CalendarPlus, Check, CircleDot, MessageSquare, Star, StopCircle, UserRound, X } from 'lucide-react';
import { rentalsApi } from '../../services/endpoints';
import type { Rental, RentalReviewStatus } from '../../types';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Alert, Badge, Button, Card, ConfirmDialog, Detail, ErrorState, Field, Input, Modal, PageLoader, StarInput, Textarea } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { dateAr, money, toDateInput } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

export default function RentalDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data: rental, loading, error, reload } = useAsync<Rental>(() => rentalsApi.get(id as string), [id]);
  const [reviewState, setReviewState] = useState<RentalReviewStatus | null>(null);
  const [extOpen, setExtOpen] = useState(false);
  const [newEnd, setNewEnd] = useState('');
  const [endOpen, setEndOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');

  const loadReview = () => { if (id) rentalsApi.reviewStatus(Number(id)).then(setReviewState).catch(() => setReviewState(null)); };
  useEffect(() => { loadReview(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id, rental?.status]);
  useEffect(() => { if (rental?.end_date) setNewEnd(toDateInput(addDaysFrom(rental.end_date, 90))); }, [rental?.end_date]);

  if (loading) return <PageLoader />;
  if (error || !rental) return <ErrorState message={error ?? 'سجل الإيجار غير موجود'} onRetry={reload} />;

  const isOwner = user?.id === rental.owner_id;
  const isStudent = user?.role === 'student';
  const type = rentalTypeOf(rental.rental_type);
  const myTenant = rental.tenants?.find((t) => t.student_id === user?.id);
  const waitingStudent = rental.status === 'pending' && isStudent && myTenant?.status === 'pending';
  const ext = rental.pending_extension;
  const act = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try { await fn(); toast.success(success); await reload(true); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const steps = [
    { label: 'تسجيل الإيجار', date: rental.created_at, done: true },
    { label: 'بداية السكن', date: rental.start_date, done: rental.status === 'active' || rental.status === 'ended' },
    { label: rental.ended_early_at ? 'انتهى مبكرًا' : 'نهاية الإيجار', date: rental.ended_early_at ?? rental.end_date, done: rental.status === 'ended' },
  ];

  const submitReview = async () => {
    if (rating < 1) { toast.warn('اختر عدد النجوم أولًا'); return; }
    setBusy(true);
    try { await rentalsApi.submitReview(rental.id, { rating, comment: comment.trim() || undefined }); toast.success('تم إرسال تقييمك'); setRating(0); setComment(''); loadReview(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to="/rentals" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700"><ArrowRight size={16} />كل الإيجارات</Link>
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><Link to={`/properties/${rental.property_id}`} className="text-2xl font-bold text-ink-900 hover:text-brand-700">{rental.property_title}</Link><p className="mt-1 text-ink-500">{rental.property_city} · {rental.property_address}</p></div>
          <div className="flex gap-2">{rental.source === 'external' && <Badge tone="muted">خارج المنصة</Badge>}<StatusBadge kind="rental" value={rental.status} /></div>
        </div>
        <dl className="mt-6 grid gap-5 sm:grid-cols-3">
          <Detail label="نظام التأجير">{type.title}</Detail>
          <Detail label="الإيجار الشهري">{rental.rent_amount ? money(rental.rent_amount) : 'غير محدد'}</Detail>
          <Detail label="عدد الوحدات">{rental.units_used.toLocaleString('ar-EG')}</Detail>
          <Detail label="البداية">{dateAr(rental.start_date)}</Detail>
          <Detail label="النهاية">{rental.end_date ? dateAr(rental.end_date) : 'مفتوحة'}</Detail>
          <Detail label={isOwner ? 'المستأجر' : 'المالك'}>{rental.other_party_name ?? '—'}</Detail>
        </dl>
        {rental.notes && <p className="mt-5 rounded-xl bg-ink-50 p-4 text-[15px] leading-8 text-ink-700"><span className="font-bold">ملاحظات الاتفاق: </span>{rental.notes}</p>}
        {rental.end_reason && <p className="mt-3 rounded-xl bg-sand-50 p-4 text-[15px] leading-8 text-ink-700"><span className="font-bold">سبب الإنهاء المبكر: </span>{rental.end_reason}</p>}
        {rental.tenants && rental.tenants.length > 1 && <ul className="mt-5 flex flex-wrap gap-2">{rental.tenants.map((t) => <li key={t.student_id} className="inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-3 py-1 text-sm font-medium text-ink-700"><UserRound size={14} />{t.student_name}</li>)}</ul>}
        <ol className="mt-7 grid gap-3 sm:grid-cols-3">
          {steps.map((step) => (<li key={step.label} className={cx('rounded-2xl border p-4', step.done ? 'border-brand-200 bg-brand-50' : 'border-ink-200 bg-white')}><p className={cx('flex items-center gap-2 text-sm font-bold', step.done ? 'text-brand-800' : 'text-ink-500')}>{step.done ? <Check size={16} /> : <CircleDot size={16} />}{step.label}</p><p className="mt-1 text-sm text-ink-600">{dateAr(step.date)}</p></li>))}
        </ol>
      </Card>

      {/* Actions */}
      {waitingStudent && (
        <Card className="border-sand-300 bg-sand-50 p-6"><h2 className="text-lg font-bold text-ink-900">المالك يقترح عليك هذا الإيجار</h2><p className="mt-1 text-ink-600">وافق ليصبح الإيجار ساريًا، أو ارفض إن لم يناسبك.</p>
          <div className="mt-4 flex gap-2"><Button loading={busy} onClick={() => act(() => rentalsApi.respond(rental.id, true), 'تم قبول الإيجار')}>قبول</Button><Button variant="dangerSoft" disabled={busy} onClick={() => act(() => rentalsApi.respond(rental.id, false), 'تم رفض الاقتراح')}>رفض</Button></div></Card>
      )}
      {isOwner && rental.status === 'pending' && rental.source === 'platform' && (
        <Card className="p-6"><h2 className="text-lg font-bold text-ink-900">بانتظار رد الطالب</h2><p className="mt-1 text-ink-600">له مهلة سبعة أيام. يمكنك إلغاء الاقتراح قبل رده.</p><Button className="mt-4" variant="secondary" loading={busy} onClick={() => act(() => rentalsApi.cancel(rental.id), 'تم إلغاء الاقتراح')}>إلغاء الاقتراح</Button></Card>
      )}
      {rental.status === 'active' && rental.source === 'platform' && (
        <Card className="p-6">
          <h2 className="mb-1 text-lg font-bold text-ink-900">إدارة الإيجار</h2>
          {ext ? (
            <div className="mt-3 rounded-2xl bg-brand-50 p-4">
              <p className="flex items-center gap-2 font-bold text-brand-900"><CalendarClock size={18} />اقتراح تمديد حتى {dateAr(ext.new_end_date)}</p>
              {ext.proposed_by === user?.id ? (<div className="mt-3 flex items-center gap-3"><span className="text-sm text-ink-600">بانتظار رد الطرف الآخر.</span><Button size="sm" variant="secondary" loading={busy} onClick={() => act(() => rentalsApi.respondExtension(ext.id, false), 'تم سحب الاقتراح')}>سحب الاقتراح</Button></div>)
                : (<div className="mt-3 flex gap-2"><Button size="sm" loading={busy} onClick={() => act(() => rentalsApi.respondExtension(ext.id, true), 'تم تمديد الإيجار')}><Check size={15} />موافقة</Button><Button size="sm" variant="dangerSoft" disabled={busy} onClick={() => act(() => rentalsApi.respondExtension(ext.id, false), 'تم رفض التمديد')}><X size={15} />رفض</Button></div>)}
            </div>
          ) : <p className="text-ink-600">يمكن لأي طرف اقتراح تمديد المدة، أو إنهاء الإيجار مبكرًا مع ذكر السبب.</p>}
          <div className="mt-4 flex flex-wrap gap-2.5">
            {!ext && <Button variant="secondary" onClick={() => setExtOpen(true)}><CalendarPlus size={17} />اقتراح تمديد</Button>}
            <Button variant="dangerSoft" onClick={() => setEndOpen(true)}><StopCircle size={17} />إنهاء الإيجار الآن</Button>
          </div>
        </Card>
      )}
      {rental.status === 'active' && rental.source === 'external' && isOwner && (
        <Card className="p-6"><h2 className="text-lg font-bold text-ink-900">إيجار خارج المنصة</h2><p className="mt-1 text-ink-600">سجّلته لتحجب الأماكن المؤجرة. أنهِه عند إخلاء الوحدة.</p><Button className="mt-4" variant="dangerSoft" loading={busy} onClick={() => act(() => rentalsApi.endExternal(rental.id), 'تم إنهاء الإيجار')}>إنهاء الإيجار</Button></Card>
      )}

      {/* Reviews */}
      {rental.status === 'ended' && reviewState && (
        <Card className="p-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-bold text-ink-900"><Star size={20} className="text-sand-500" />تقييم التجربة</h2>
          {reviewState.my_review ? (
            <Alert tone="ok" title="شكرًا، وصل تقييمك">{reviewState.reviews_revealed ? 'ظهر التقييمان الآن في الملفات العامة.' : reviewState.waiting_for_other ? 'يظهر التقييم للجميع عندما يكتب الطرف الآخر رأيه أو تنتهي المهلة.' : null}</Alert>
          ) : reviewState.eligible ? (
            <div className="space-y-4">
              <p className="text-ink-600">{isOwner ? 'قيّم التزام الطالب وتعامله.' : 'قيّم المالك والعقار.'} التقييم يظهر للجميع بعد أن يكتب الطرفان رأيهما، {reviewState.days_remaining > 0 && `ومتبقي ${reviewState.days_remaining.toLocaleString('ar-EG')} يومًا للتقييم.`}</p>
              <StarInput value={rating} onChange={setRating} />
              <Field label="تعليقك (اختياري)"><Textarea value={comment} maxLength={1000} onChange={(event) => setComment(event.target.value)} /></Field>
              <Button loading={busy} disabled={rating < 1} onClick={submitReview}>إرسال التقييم</Button>
            </div>
          ) : <p className="text-ink-600">{reviewState.reviews_revealed ? 'اكتملت فترة التقييم.' : 'لا يمكن إضافة تقييم لهذا الإيجار حاليًا.'}</p>}
        </Card>
      )}

      {rental.conversation_id && <Link to={`/messages/${rental.conversation_id}`} className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"><MessageSquare size={17} />افتح المحادثة مع {rental.other_party_name}</Link>}

      <Modal open={extOpen} onClose={() => setExtOpen(false)} title="اقتراح تمديد الإيجار" size="sm" footer={<><Button variant="ghost" onClick={() => setExtOpen(false)}>إلغاء</Button><Button loading={busy} onClick={async () => { await act(() => rentalsApi.proposeExtension(rental.id, newEnd), 'أُرسل اقتراح التمديد'); setExtOpen(false); }}>إرسال الاقتراح</Button></>}>
        <Field label="تاريخ النهاية الجديد" hint={`النهاية الحالية: ${dateAr(rental.end_date)}. الحد الأقصى ٢٤ شهرًا من البداية.`}><Input type="date" min={toDateInput(rental.end_date)} value={newEnd} onChange={(event) => setNewEnd(event.target.value)} /></Field>
      </Modal>
      <ConfirmDialog open={endOpen} onClose={() => setEndOpen(false)} danger title="إنهاء الإيجار الآن" confirmLabel="إنهاء الإيجار" reasonLabel="سبب الإنهاء" reasonRequired reasonMin={3}
        message="سيُنهى الإيجار اليوم ويُخطر الطرف الآخر. إن كنت المالك وكان هذا آخر إيجار فسيحتاج العقار إلى تحديث وإعادة نشر." onConfirm={async (reason) => { await act(() => rentalsApi.endEarly(rental.id, reason), 'تم إنهاء الإيجار'); setEndOpen(false); }} />
    </div>
  );
}

const addDaysFrom = (date: string, days: number) => { const d = new Date(date); d.setDate(d.getDate() + days); return d; };
