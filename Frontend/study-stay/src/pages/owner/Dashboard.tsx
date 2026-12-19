import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Building2, ClipboardList, Eye, Heart, KeyRound, MessageSquare, Plus, Star } from 'lucide-react';
import { propertiesApi, rentalsApi, type OwnerStats } from '../../services/endpoints';
import type { Property, RentalRequest } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { Alert, Avatar, Card, LinkButton, Skeleton, Stat } from '../../components/ui';
import { StatusBadge } from '../../components/common/StatusBadge';
import { num, relativeTime } from '../../lib/format';

export default function OwnerDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<OwnerStats | null>(null);
  const [properties, setProperties] = useState<Property[] | null>(null);
  const [requests, setRequests] = useState<RentalRequest[]>([]);
  useEffect(() => {
    propertiesApi.stats().then(setStats).catch(() => setStats(null));
    propertiesApi.mine().then(setProperties).catch(() => setProperties([]));
    rentalsApi.incomingRequests({ status: 'pending' }).then(setRequests).catch(() => setRequests([]));
  }, []);
  if (!user) return null;

  const attention = (properties ?? []).filter((p) => p.approval_status === 'rejected' || p.availability_status === 'needs_update');
  const waiting = (properties ?? []).filter((p) => p.approval_status === 'pending');

  return (
    <div className="space-y-8">
      <section className="pattern-star relative overflow-hidden rounded-[28px] bg-brand-800 p-7 text-white sm:p-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(245,173,47,0.22),transparent_50%)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div><p className="text-brand-200">أهلًا {user.name.split(' ')[0]} 👋</p><h1 className="mt-1 text-[32px] font-bold leading-tight sm:text-[38px]">لوحة تحكم عقاراتك</h1><p className="mt-2 max-w-lg text-brand-100">تابع الطلبات والأماكن المتاحة وأداء إعلاناتك من مكان واحد.</p></div>
          <LinkButton to="/owner/properties/new" variant="accent" size="lg"><Plus size={19} />إضافة عقار</LinkButton>
        </div>
      </section>

      {attention.length > 0 && (
        <div className="space-y-3">{attention.map((p) => (
          <Alert key={p.id} tone={p.approval_status === 'rejected' ? 'bad' : 'warn'} title={p.approval_status === 'rejected' ? `تم رفض «${p.title}»` : `«${p.title}» يحتاج تحديثًا`} action={<LinkButton to={`/owner/properties/${p.id}/edit`} size="sm" variant="accent">{p.availability_status === 'needs_update' ? 'تحديث وإعادة نشر' : 'تعديل'}</LinkButton>}>
            {p.approval_status === 'rejected' ? p.rejection_reason : 'انتهى آخر إيجار فاختفى العقار من البحث حتى تحدّث بياناته وصوره.'}</Alert>))}</div>
      )}
      {!user.phone && <Alert tone="info" title="أضف رقم هاتفك" action={<LinkButton to="/settings" size="sm">إضافة</LinkButton>}>لا يمكنك نشر عقار قبل إضافة رقم هاتف.</Alert>}

      <section aria-label="إحصائيات">
        {!stats ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-24" />)}</div> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="عقارات ظاهرة للطلاب" value={num(stats.properties.approved)} icon={<Building2 size={24} />} hint={`${num(stats.properties.total)} إجمالي`} />
            <Stat label="طلبات إيجار جديدة" value={num(stats.rentals.pending_requests)} icon={<ClipboardList size={24} />} tone="sand" />
            <Stat label="إيجارات سارية" value={num(stats.rentals.active_rentals)} icon={<KeyRound size={24} />} tone="ok" />
            <Stat label="رسائل غير مقروءة" value={num(stats.messages.unread)} icon={<MessageSquare size={24} />} tone="brand" />
            <Stat label="مشاهدات إعلاناتك" value={num(stats.properties.total_views)} icon={<Eye size={24} />} />
            <Stat label="مرات الحفظ" value={num(stats.favorites.total_favorites)} icon={<Heart size={24} />} tone="bad" />
            <Stat label="متوسط التقييم" value={stats.reviews.total_reviews ? num(stats.reviews.average_rating) : '—'} icon={<Star size={24} />} tone="sand" hint={`${num(stats.reviews.total_reviews)} تقييم`} />
            <Stat label="قيد المراجعة" value={num(stats.properties.pending)} icon={<Building2 size={24} />} tone="sand" />
          </div>)}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-ink-900">أحدث طلبات الإيجار</h2><Link to="/owner/requests" className="text-sm font-semibold text-brand-700 hover:underline">عرض الكل</Link></div>
          {requests.length === 0 ? <p className="rounded-xl bg-ink-50 p-5 text-center text-ink-500">لا توجد طلبات جديدة بانتظار ردك.</p> : (
            <ul className="divide-y divide-ink-100">{requests.slice(0, 4).map((r) => (<li key={r.id}><Link to="/owner/requests" className="flex items-center gap-3 py-3 hover:opacity-80"><Avatar name={r.student_name} src={r.student_image} size={42} /><div className="min-w-0 flex-1"><p className="truncate font-bold text-ink-900">{r.student_name}</p><p className="truncate text-sm text-ink-500">{r.property_title}</p></div><span className="text-xs text-ink-400">{relativeTime(r.created_at)}</span></Link></li>))}</ul>)}
        </Card>
        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-ink-900">عقاراتك</h2><Link to="/owner/properties" className="text-sm font-semibold text-brand-700 hover:underline">إدارة</Link></div>
          {properties === null ? <Skeleton className="h-28" /> : properties.length === 0 ? <p className="rounded-xl bg-ink-50 p-5 text-center text-ink-500">لم تضف عقارات بعد.</p> : (
            <ul className="divide-y divide-ink-100">{properties.slice(0, 5).map((p) => (<li key={p.id} className="flex items-center justify-between gap-3 py-3"><Link to={`/properties/${p.id}`} className="min-w-0 flex-1 truncate font-semibold text-ink-800 hover:text-brand-700">{p.title}</Link><StatusBadge kind="property" value={p.approval_status === 'approved' ? p.availability_status : p.approval_status} /></li>))}</ul>)}
          {waiting.length > 0 && <p className="mt-3 text-sm text-ink-500">{num(waiting.length)} عقار بانتظار مراجعة الإدارة.</p>}
        </Card>
      </div>

      {user.verification_status !== 'verified' && (
        <Card className="flex flex-wrap items-center gap-5 border-brand-200 bg-brand-50 p-6"><span className="grid size-14 place-items-center rounded-2xl bg-white text-brand-700 shadow-card"><BadgeCheck size={30} /></span><div className="min-w-[220px] flex-1"><h2 className="text-lg font-bold text-ink-900">وثّق حسابك لتكسب ثقة الطلاب</h2><p className="text-ink-600">تظهر شارة «مالك موثّق» على إعلاناتك وتزيد طلبات الإيجار.</p></div><LinkButton to="/settings" variant="primary">{user.verification_requested_at ? 'متابعة الطلب' : 'طلب التوثيق'}</LinkButton></Card>
      )}
    </div>
  );
}
