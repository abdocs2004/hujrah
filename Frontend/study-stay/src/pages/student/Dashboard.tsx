import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, ClipboardList, Heart, KeyRound, MessageSquare, Search, Users } from 'lucide-react';
import { propertiesApi, rentalsApi } from '../../services/endpoints';
import type { Property, Rental, RentalRequest } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useUniversities } from '../../context/UniversitiesContext';
import { Alert, Button, Card, LinkButton, Select } from '../../components/ui';
import { PropertyCard, PropertyCardSkeleton } from '../../components/property/PropertyCard';
import { RentalCard } from '../../components/rentals/RentalCard';
import { dateAr, num } from '../../lib/format';
import { useNavigate } from 'react-router-dom';

export default function StudentDashboard() {
  const { user } = useAuth();
  const universities = useUniversities();
  const navigate = useNavigate();
  const [uni, setUni] = useState(user?.university_id ? String(user.university_id) : '');
  const [nearby, setNearby] = useState<Property[] | null>(null);
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [requests, setRequests] = useState<RentalRequest[]>([]);

  useEffect(() => { rentalsApi.mine().then(setRentals).catch(() => setRentals([])); rentalsApi.myRequests().then(setRequests).catch(() => setRequests([])); }, []);
  useEffect(() => {
    setNearby(null);
    propertiesApi.search({ university_id: uni, sort: uni ? 'distance' : '', limit: 3 }).then((page) => setNearby(page.items)).catch(() => setNearby([]));
  }, [uni]);

  if (!user) return null;
  const active = rentals.find((r) => r.status === 'active');
  const proposals = rentals.filter((r) => r.status === 'pending' && r.tenant_status === 'pending');
  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const checklist = [
    { done: Boolean(user.email_verified), label: 'تفعيل البريد الإلكتروني', to: '/verify-email' },
    { done: Boolean(user.university_id), label: 'اختيار جامعتك', to: '/settings' },
    { done: Boolean(user.gender), label: 'تحديد النوع (لمطابقة السكن المخصص)', to: '/settings' },
    { done: Boolean(user.phone), label: 'إضافة رقم هاتفك', to: '/settings' },
  ];
  const incomplete = checklist.filter((item) => !item.done);

  return (
    <div className="space-y-8">
      <section className="pattern-star relative overflow-hidden rounded-[28px] bg-brand-800 p-7 text-white sm:p-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(245,173,47,0.22),transparent_50%)]" />
        <div className="relative">
          <p className="text-brand-200">أهلًا {user.name.split(' ')[0]} 👋</p>
          <h1 className="mt-1 max-w-xl text-[32px] font-bold leading-tight sm:text-[38px]">لنجد لك سكنًا قريبًا من جامعتك</h1>
          <div className="mt-6 flex max-w-xl flex-col gap-3 rounded-3xl bg-white p-2.5 sm:flex-row">
            <div className="flex-1 text-ink-900"><Select aria-label="جامعتك" value={uni} onChange={(event) => setUni(event.target.value)} className="h-12 border-0 bg-ink-50 font-medium"><option value="">كل الجامعات</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div>
            <Button variant="accent" size="lg" onClick={() => navigate(uni ? `/search?university_id=${uni}&sort=distance` : '/search')}><Search size={19} />ابحث</Button>
          </div>
        </div>
      </section>

      {proposals.length > 0 && (
        <Alert tone="warn" title={`لديك ${num(proposals.length)} ${proposals.length === 1 ? 'اقتراح إيجار' : 'اقتراحات إيجار'} بانتظار ردك`} action={<LinkButton to="/rentals" size="sm" variant="accent">عرض</LinkButton>}>قبول الاقتراح يجعل الإيجار ساريًا. للمالك صبر محدود على ردك.</Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          {active && (<section><h2 className="mb-4 text-xl font-bold text-ink-900">إيجارك الحالي</h2><RentalCard rental={active} />{active.end_date && <p className="mt-2 text-sm text-ink-500">ينتهي في {dateAr(active.end_date)}</p>}</section>)}
          <section>
            <div className="mb-4 flex items-end justify-between"><h2 className="text-xl font-bold text-ink-900">{uni ? 'الأقرب لجامعتك' : 'أحدث العقارات'}</h2><Link to={uni ? `/search?university_id=${uni}&sort=distance` : '/search'} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:gap-2">عرض الكل<ArrowLeft size={15} /></Link></div>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{nearby === null ? [1, 2, 3].map((n) => <PropertyCardSkeleton key={n} />) : nearby.length === 0 ? <p className="col-span-full rounded-2xl bg-white p-6 text-ink-500 shadow-card">لا توجد عقارات متاحة قريبة حاليًا. جرّب جامعة أخرى أو تصفح المجتمع.</p> : nearby.map((property) => <PropertyCard key={property.id} property={property} />)}</div>
          </section>
        </div>
        <aside className="space-y-5">
          {incomplete.length > 0 && (
            <Card className="p-5"><h2 className="mb-3 font-bold text-ink-900">أكمل ملفك ({num(checklist.length - incomplete.length)}/{num(checklist.length)})</h2>
              <ul className="space-y-2">{checklist.map((item) => (<li key={item.label}>{item.done ? <span className="flex items-center gap-2.5 text-sm text-ink-400 line-through"><span className="grid size-5 place-items-center rounded-full bg-ok-50 text-ok-700"><Check size={13} /></span>{item.label}</span> : <Link to={item.to} className="flex items-center gap-2.5 text-sm font-semibold text-brand-700 hover:underline"><span className="size-5 rounded-full border-2 border-ink-300" />{item.label}</Link>}</li>))}</ul></Card>
          )}
          <Card className="p-5">
            <h2 className="mb-3 font-bold text-ink-900">اختصارات</h2>
            <ul className="space-y-1">
              {[{ to: '/student/requests', icon: ClipboardList, label: 'طلبات الإيجار', extra: pendingRequests.length ? `${num(pendingRequests.length)} معلّق` : '' }, { to: '/student/favorites', icon: Heart, label: 'المفضلة' }, { to: '/community', icon: Users, label: 'مجتمع الطلاب' }, { to: '/messages', icon: MessageSquare, label: 'الرسائل' }, { to: '/rentals', icon: KeyRound, label: 'إيجاراتي' }].map((item) => (
                <li key={item.to}><Link to={item.to} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold text-ink-700 transition hover:bg-ink-50"><item.icon size={19} className="text-brand-600" />{item.label}{item.extra && <span className="ms-auto rounded-full bg-sand-100 px-2 text-xs font-bold text-sand-700">{item.extra}</span>}</Link></li>))}
            </ul>
          </Card>
          <Card className="bg-sand-50 p-5"><h2 className="font-bold text-ink-900">تبحث مع أصدقائك؟</h2><p className="mt-1.5 text-sm leading-7 text-ink-600">انشر طلبك في المجتمع وحدّد حجم مجموعتك لتصلك العروض المناسبة.</p><LinkButton to="/community" size="sm" variant="accent" className="mt-3">انشر طلبك</LinkButton></Card>
        </aside>
      </div>
    </div>
  );
}
