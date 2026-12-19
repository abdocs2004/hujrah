import { Link } from 'react-router-dom';
import { Building2, ClipboardCheck, Flag, KeyRound, MessageSquare, ScrollText, Users, BadgeCheck, RefreshCw, CalendarClock } from 'lucide-react';
import { adminApi } from '../../services/endpoints';
import { useAsync } from '../../lib/useAsync';
import { Alert, Card, ErrorState, PageHeader, PageLoader, Stat } from '../../components/ui';
import { num, relativeTime } from '../../lib/format';

export default function AdminOverview() {
  const stats = useAsync(() => adminApi.stats(), []);
  const activity = useAsync(() => adminApi.activity(), []);
  if (stats.loading) return <PageLoader />;
  if (stats.error || !stats.data) return <ErrorState message={stats.error ?? 'تعذر تحميل الإحصائيات'} onRetry={stats.reload} />;
  const s = stats.data;
  const queues = [
    { to: '/admin/properties', label: 'عقارات تنتظر المراجعة', value: s.properties.pending_properties, extra: s.moderation.edited_waiting ? `منها ${num(s.moderation.edited_waiting)} تعديل` : '' },
    { to: '/admin/reports', label: 'بلاغات معلّقة', value: s.reports.pending_reports },
    { to: '/admin/verification', label: 'طلبات توثيق', value: s.moderation.pending_verifications },
  ];
  const maxProps = Math.max(1, ...s.by_university.map((u) => Number(u.properties)));
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="لوحة الإدارة" title="نظرة عامة على المنصة" subtitle="الطوابير التي تحتاج قرارك أولًا، ثم مؤشرات النمو." />
      <section aria-label="الطوابير" className="grid gap-4 md:grid-cols-3">
        {queues.map((queue) => (
          <Link key={queue.to} to={queue.to} className={`rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:shadow-lift ${queue.value > 0 ? 'border-sand-300 bg-sand-50' : 'border-ink-200/70 bg-white'}`}>
            <p className="text-sm font-semibold text-ink-600">{queue.label}</p>
            <p className="mt-1 font-display text-[44px] font-bold leading-none text-ink-900">{num(queue.value)}</p>
            <p className="mt-2 text-sm font-semibold text-brand-700">{queue.value > 0 ? `${queue.extra ? `${queue.extra} · ` : ''}افتح الطابور ←` : 'لا يوجد ما يحتاج مراجعة ✓'}</p>
          </Link>))}
      </section>
      {s.rentals.ending_in_7_days > 0 && <Alert tone="info" title={`${num(s.rentals.ending_in_7_days)} إيجار ينتهي خلال ٧ أيام`}>سيتحول العقار لحالة «يحتاج تحديثًا» عند انتهاء آخر إيجار.</Alert>}
      <section aria-label="مؤشرات" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="المستخدمون" value={num(s.users.total_users)} icon={<Users size={24} />} hint={`${num(s.users.students)} طالب · ${num(s.users.owners)} مالك`} />
        <Stat label="العقارات المعتمدة" value={num(s.properties.approved_properties)} icon={<Building2 size={24} />} tone="ok" hint={`${num(s.properties.total_properties)} إجمالي`} />
        <Stat label="إيجارات سارية" value={num(s.rentals.active_rentals)} icon={<KeyRound size={24} />} tone="ok" hint={`${num(s.rentals.ended_rentals)} منتهٍ`} />
        <Stat label="طلبات إيجار معلّقة" value={num(s.rentals.pending_rental_requests)} icon={<ClipboardCheck size={24} />} tone="sand" />
        <Stat label="عقارات تحتاج تحديثًا" value={num(s.rentals.properties_needing_update)} icon={<RefreshCw size={24} />} tone="sand" />
        <Stat label="منشورات نشطة" value={num(s.posts.active_posts)} icon={<ScrollText size={24} />} hint={`${num(s.posts.hidden_posts)} مخفي`} />
        <Stat label="رسائل اليوم" value={num(s.messages.today_messages)} icon={<MessageSquare size={24} />} hint={`${num(s.messages.total_messages)} إجمالي`} />
        <Stat label="بلاغات معلّقة" value={num(s.reports.pending_reports)} icon={<Flag size={24} />} tone="bad" />
      </section>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card className="p-6"><h2 className="mb-5 text-lg font-bold text-ink-900">العقارات المعتمدة حسب الجامعة</h2>
          <ul className="space-y-3.5">{s.by_university.map((u) => (<li key={u.id}><div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold text-ink-800">{u.name}</span><span className="font-bold text-brand-800">{num(u.properties)}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${(Number(u.properties) / maxProps) * 100}%` }} /></div></li>))}</ul></Card>
        <Card className="p-6"><h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-ink-900"><CalendarClock size={19} className="text-brand-600" />آخر النشاط</h2>
          {activity.data ? (<div className="space-y-5"><div><p className="mb-2 text-xs font-bold text-ink-400">مستخدمون جدد</p><ul className="space-y-2">{activity.data.recentUsers.map((u) => <li key={u.id} className="flex justify-between text-sm"><span className="font-semibold text-ink-800">{u.name} <span className="font-normal text-ink-400">· {u.role === 'owner' ? 'مالك' : u.role === 'admin' ? 'إدارة' : 'طالب'}</span></span><span className="text-ink-400">{relativeTime(u.created_at)}</span></li>)}</ul></div>
            <div><p className="mb-2 text-xs font-bold text-ink-400">عقارات جديدة</p><ul className="space-y-2">{activity.data.recentProperties.map((p) => <li key={p.id} className="flex justify-between gap-3 text-sm"><span className="truncate font-semibold text-ink-800">{p.title}</span><span className="shrink-0 text-ink-400">{relativeTime(p.created_at)}</span></li>)}</ul></div></div>) : <p className="text-sm text-ink-500">جاري التحميل…</p>}
        </Card>
      </div>
      <p className="flex items-center gap-2 text-sm text-ink-400"><BadgeCheck size={16} />كل إجراءات الإدارة تُسجَّل في «سجل الإجراءات».</p>
    </div>
  );
}
