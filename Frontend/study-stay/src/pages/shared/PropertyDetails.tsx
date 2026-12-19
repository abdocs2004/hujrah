import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, Bath, BedDouble, Building2, Calendar, Check, Flag, Footprints, Heart, Link2, Mail, MapPin, MessageSquare, Pencil, Phone, Ruler, Sofa, Users } from 'lucide-react';
import { propertiesApi, chatApi, favoritesApi, rentalsApi } from '../../services/endpoints';
import type { Property, ReviewsSummary } from '../../types';
import { useAsync } from '../../lib/useAsync';
import { Gallery } from '../../components/property/Gallery';
import { RequestRentalDialog } from '../../components/property/RequestRentalDialog';
import { PropertyLocationMap } from '../../components/map/PropertyLocationMap';
import { ReportDialog } from '../../components/common/ReportDialog';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Alert, Avatar, Badge, Button, Card, ErrorState, LinkButton, PageLoader, Stars } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { dateAr, distanceLabel, money, num, relativeTime, travelLabel } from '../../lib/format';
import { featureLabel, genderLabel, rentalTypeOf } from '../../lib/constants';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

export default function PropertyDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { data: property, loading, error, reload } = useAsync<Property>(() => propertiesApi.get(id as string), [id]);
  const [reviews, setReviews] = useState<ReviewsSummary | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [fav, setFav] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (property) setFav(Boolean(property.is_favorite)); }, [property]);
  useEffect(() => { if (id) propertiesApi.reviews(Number(id)).then(setReviews).catch(() => setReviews(null)); }, [id]);

  if (loading) return <PageLoader label="جاري تحميل العقار…" />;
  if (error || !property) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message={error ?? 'العقار غير موجود أو لم يعد متاحًا'} onRetry={reload} /><div className="mt-5 text-center"><LinkButton to="/search" variant="secondary">العودة للبحث</LinkButton></div></div>;

  const p = property;
  const type = rentalTypeOf(p.rental_type);
  const isOwner = user?.id === p.owner_id;
  const isStudent = user?.role === 'student';
  const images = p.images ?? [];
  const nearest = p.nearby_universities?.[0];
  const available = p.approval_status === 'approved' && p.availability_status === 'available' && p.available_units > 0;
  const loginNext = `/login?next=${encodeURIComponent(`/properties/${p.id}`)}`;

  const toggleFavorite = async () => {
    if (!user) { navigate(loginNext); return; }
    const next = !fav;
    setFav(next);
    try { if (next) await favoritesApi.addProperty(p.id); else await favoritesApi.removeProperty(p.id); toast.success(next ? 'تمت الإضافة إلى المفضلة' : 'أُزيل من المفضلة'); } catch (err) { setFav(!next); toast.error(errorMessage(err)); }
  };
  const contactOwner = async () => {
    if (!user) { navigate(loginNext); return; }
    setBusy(true);
    try { const conv = await chatApi.start({ user1_id: user.id, user2_id: p.owner_id, property_id: p.id }); navigate(`/messages/${conv.id}`); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(window.location.href); toast.success('تم نسخ رابط العقار'); } catch { toast.error('تعذر نسخ الرابط'); } };
  const cancelRequest = async () => { if (!p.my_request) return; try { await rentalsApi.cancelRequest(p.my_request.id); toast.success('تم إلغاء الطلب'); void reload(true); } catch (err) { toast.error(errorMessage(err)); } };

  const cta = () => {
    if (isOwner) return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2"><StatusBadge kind="property" value={p.approval_status} /><StatusBadge kind="property" value={p.availability_status} /></div>
        {p.approval_status === 'pending' && <Alert tone="warn">هذا العقار قيد مراجعة الإدارة ولا يظهر للطلاب بعد.</Alert>}
        {p.approval_status === 'rejected' && <Alert tone="bad" title="تم رفض العقار">{p.rejection_reason}</Alert>}
        <LinkButton to={`/owner/properties/${p.id}/edit`} full><Pencil size={17} />تعديل العقار</LinkButton>
        <LinkButton to="/owner/properties" variant="secondary" full>إدارة عقاراتي</LinkButton>
      </div>
    );
    if (user?.role === 'admin') return <LinkButton to="/admin/properties" variant="secondary" full>مراجعة العقارات</LinkButton>;
    if (user?.role === 'owner') return <Alert tone="info">أنت مسجّل كمالك. يمكنك فقط تصفح العقارات الأخرى.</Alert>;
    if (p.my_rental) return (<div className="space-y-3"><Alert tone="ok" title={p.my_rental.status === 'active' ? 'لديك إيجار ساري هنا' : 'لديك طلب إيجار ينتظر ردك'} /><LinkButton to={`/rentals/${p.my_rental.id}`} full>فتح الإيجار</LinkButton></div>);
    if (p.my_request) return (<div className="space-y-3"><Alert tone="warn" title="طلبك قيد المراجعة">أرسلته لهذا العقار للفترة من {dateAr(p.my_request.start_date)} إلى {dateAr(p.my_request.end_date)}.</Alert><Button variant="secondary" full onClick={cancelRequest}>إلغاء الطلب</Button><Button variant="soft" full loading={busy} onClick={contactOwner}><MessageSquare size={17} />راسل المالك</Button></div>);
    if (!available) return <Alert tone="warn" title="غير متاح حاليًا">هذا العقار لا يستقبل طلبات جديدة الآن. جرّب عقارًا آخر قريبًا من جامعتك.</Alert>;
    return (
      <div className="space-y-3">
        {user ? <Button variant="accent" size="lg" full onClick={() => setRequestOpen(true)}><Calendar size={18} />اطلب هذا السكن</Button> : <LinkButton to={loginNext} variant="accent" size="lg" full>سجّل الدخول لطلب السكن</LinkButton>}
        <Button variant="secondary" size="lg" full loading={busy} onClick={contactOwner}><MessageSquare size={18} />راسل المالك</Button>
      </div>
    );
  };

  const stat = (icon: React.ReactNode, label: string) => (<div className="flex items-center gap-2.5 rounded-2xl bg-ink-50 px-4 py-3 text-[15px] font-semibold text-ink-800"><span className="text-brand-600">{icon}</span>{label}</div>);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <nav className="mb-4 text-sm text-ink-500" aria-label="مسار التنقل"><Link to="/search" className="hover:text-brand-700">البحث</Link> <span className="mx-1.5">/</span> {p.university_name && <><Link to={`/search?university_id=${p.university_id}&sort=distance`} className="hover:text-brand-700">{p.university_name}</Link> <span className="mx-1.5">/</span></>}<span className="text-ink-800">{p.title}</span></nav>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex flex-wrap gap-2"><Badge tone="brand">{type.title}</Badge>{p.gender_policy !== 'any' && <Badge tone="sand">{genderLabel(p.gender_policy)}</Badge>}{p.owner_verified && <Badge tone="ok"><BadgeCheck size={13} />مالك موثّق</Badge>}</div>
          <h1 className="text-[32px] font-bold leading-tight text-ink-900">{p.title}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-ink-500"><MapPin size={17} />{p.city} · {p.address}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={copyLink}><Link2 size={16} />نسخ الرابط</Button>
          {!isOwner && user?.role !== 'owner' && <Button variant="secondary" size="sm" onClick={toggleFavorite} aria-pressed={fav}><Heart size={16} className={fav ? 'fill-bad-600 text-bad-600' : ''} />{fav ? 'محفوظ' : 'حفظ'}</Button>}
        </div>
      </div>

      <Gallery images={images} title={p.title} />

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-9">
          {nearest && (
            <Card className="overflow-hidden border-brand-200 bg-gradient-to-l from-brand-50 to-white p-5">
              <div className="flex flex-wrap items-center gap-4">
                <span className="grid size-14 place-items-center rounded-2xl bg-brand-700 text-white"><Footprints size={26} /></span>
                <div><p className="text-sm font-semibold text-brand-700">أقرب جامعة</p><p className="text-xl font-bold text-ink-900">{nearest.name}</p><p className="text-[15px] text-ink-600">{distanceLabel(nearest.distance_km)} · {travelLabel(nearest.distance_km)}</p></div>
              </div>
            </Card>
          )}

          <section aria-labelledby="facts"><h2 id="facts" className="sr-only">مواصفات العقار</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stat(<BedDouble size={20} />, `${num(p.rooms)} غرف`)}{stat(<Bath size={20} />, `${num(p.bathrooms)} حمام`)}{stat(<Sofa size={20} />, `${num(p.halls)} صالة`)}{stat(<Ruler size={20} />, Number(p.size) ? `${num(p.size)} م²` : 'غير محددة')}
            </div>
          </section>

          <section><h2 className="mb-3 text-2xl font-bold text-ink-900">عن السكن</h2><p className="whitespace-pre-line text-[16px] leading-9 text-ink-700">{p.description}</p></section>

          {p.features.length > 0 && (
            <section><h2 className="mb-4 text-2xl font-bold text-ink-900">المرافق والمميزات</h2>
              <ul className="grid gap-3 sm:grid-cols-2">{p.features.map((feature) => <li key={feature} className="flex items-center gap-3 text-[15px] font-medium text-ink-800"><span className="grid size-7 place-items-center rounded-full bg-ok-50 text-ok-700"><Check size={16} /></span>{featureLabel(feature)}</li>)}</ul></section>
          )}

          {p.latitude !== null && p.longitude !== null && (
            <section><h2 className="mb-1 text-2xl font-bold text-ink-900">الموقع والمسافات</h2><p className="mb-4 text-sm text-ink-500">المسافة مستقيمة من موقع العقار على الخريطة. المسافة الفعلية بالطريق قد تزيد قليلًا.</p>
              <div className="h-[360px] overflow-hidden rounded-3xl border border-ink-200"><PropertyLocationMap lat={p.latitude} lng={p.longitude} universities={p.nearby_universities ?? []} /></div>
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {(p.nearby_universities ?? []).map((u, index) => (
                  <li key={u.id} className={cx('flex items-center justify-between gap-3 rounded-2xl border px-4 py-3', index === 0 ? 'border-brand-300 bg-brand-50' : 'border-ink-200 bg-white')}>
                    <span className="font-semibold text-ink-800">🎓 {u.name}</span><span className="text-sm font-bold text-brand-800">{distanceLabel(u.distance_km)}</span>
                  </li>))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-4 flex items-end justify-between"><h2 className="text-2xl font-bold text-ink-900">تقييمات من سكنوا هنا</h2>{reviews && reviews.totalReviews > 0 && <Stars value={reviews.averageRating} showValue count={reviews.totalReviews} size={18} />}</div>
            {!reviews || reviews.reviews.length === 0 ? <p className="rounded-2xl bg-ink-100 p-5 text-[15px] text-ink-600">لا توجد تقييمات لهذا العقار بعد. التقييمات تُنشر بعد انتهاء الإيجار من طلاب سكنوا فعلًا.</p> : (
              <ul className="space-y-3">{reviews.reviews.slice(0, 6).map((review) => (
                <li key={review.id} className="rounded-2xl border border-ink-200/70 bg-white p-4"><div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2.5 font-semibold text-ink-900"><Avatar name={review.reviewer_name} size={34} />{review.reviewer_name}</span><Stars value={review.rating} size={14} /></div>{review.comment && <p className="mt-2.5 leading-8 text-ink-700">{review.comment}</p>}<p className="mt-1.5 text-xs text-ink-400">{relativeTime(review.created_at)}</p></li>))}</ul>)}
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-6">
            <p className="text-sm font-semibold text-ink-500">{type.per}</p>
            <p className="mt-1 font-display text-[40px] font-bold leading-none text-brand-800">{money(p.rent)}</p>
            {p.rental_type !== 'whole' && <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-ok-700"><Users size={16} />{num(p.available_units)} من {num(p.total_units)} {p.rental_type === 'per_bed' ? 'أسرّة' : 'غرف'} متاحة</p>}
            <div className="mt-5">{cta()}</div>
            {!isOwner && user && user.role !== 'admin' && <button type="button" onClick={() => setReportOpen(true)} className="mt-4 flex w-full items-center justify-center gap-1.5 text-sm font-medium text-ink-400 hover:text-bad-600"><Flag size={14} />إبلاغ عن هذا الإعلان</button>}
          </Card>

          <Card className="p-6">
            <h2 className="mb-4 text-lg font-bold text-ink-900">صاحب العقار</h2>
            <div className="flex items-center gap-3.5"><Avatar name={p.owner_name} size={52} /><div><Link to={`/users/${p.owner_id}`} className="flex items-center gap-1.5 font-bold text-ink-900 hover:text-brand-700">{p.owner_name}{p.owner_verified && <BadgeCheck size={17} className="text-brand-600" />}</Link>{p.owner_joined_at && <p className="text-sm text-ink-500">عضو منذ {dateAr(p.owner_joined_at)}</p>}</div></div>
            {(p.owner_phone || p.owner_email) ? (
              <div className="mt-5 space-y-2.5 border-t border-ink-100 pt-4 text-[15px]">
                {p.owner_phone && <a href={`tel:${p.owner_phone}`} className="flex items-center gap-2.5 font-semibold text-ink-800 hover:text-brand-700" dir="ltr"><Phone size={17} className="text-brand-600" />{p.owner_phone}</a>}
                {p.owner_email && <a href={`mailto:${p.owner_email}`} className="flex items-center gap-2.5 font-semibold text-ink-800 hover:text-brand-700" dir="ltr"><Mail size={17} className="text-brand-600" />{p.owner_email}</a>}
              </div>
            ) : !user ? <p className="mt-4 border-t border-ink-100 pt-4 text-sm text-ink-500">سجّل الدخول وفعّل بريدك لرؤية بيانات التواصل.</p> : !user.email_verified ? <p className="mt-4 border-t border-ink-100 pt-4 text-sm text-ink-500">فعّل بريدك الإلكتروني لرؤية بيانات التواصل.</p> : null}
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-sand-50 p-3 text-xs leading-6 text-ink-600"><Building2 size={15} className="mt-1 shrink-0 text-sand-600" />عاين السكن بنفسك قبل أي اتفاق، ولا تحوّل أموالًا قبل المعاينة. المنصة لا تتعامل في المدفوعات.</p>
          </Card>
        </aside>
      </div>

      {user?.role === 'student' && <RequestRentalDialog open={requestOpen} onClose={() => setRequestOpen(false)} property={p} onDone={() => void reload(true)} />}
      {isStudent && <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} target={{ type: 'property', id: p.id }} title="إبلاغ عن الإعلان" />}
      {user && user.role === 'owner' && !isOwner && <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} target={{ type: 'property', id: p.id }} title="إبلاغ عن الإعلان" />}
    </div>
  );
}
