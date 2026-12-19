import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, BedDouble, Building2, DoorOpen, Handshake, KeyRound, MapPinned, Search, ShieldCheck, Sofa, Star, UserRoundCheck, Users } from 'lucide-react';
import { HeroMap } from '../../components/illustrations/HeroMap';
import { Button, LinkButton, Segmented, Select } from '../../components/ui';
import { useUniversities } from '../../context/UniversitiesContext';
import { propertiesApi } from '../../services/endpoints';
import { num } from '../../lib/format';
import { cx } from '../../lib/cx';

const studentSteps = [
  { icon: Search, title: 'اختر جامعتك', text: 'حدّد جامعتك وستظهر لك الشقق والأسرّة مرتبة من الأقرب، مع المسافة على الخريطة.' },
  { icon: MapPinned, title: 'قارن بثقة', text: 'صور حقيقية، سعر واضح للشقة أو الغرفة أو السرير، وتقييمات من طلاب سكنوا فعلًا.' },
  { icon: Handshake, title: 'تواصل واطلب', text: 'راسل المالك مباشرة أو أرسل طلب إيجار بالتواريخ التي تناسبك، وسيصلك رده فورًا.' },
  { icon: KeyRound, title: 'اسكن وقيّم', text: 'بعد انتهاء الإيجار تُقيّم تجربتك ويقيّمك المالك، فتصير المنصة أوثق للجميع.' },
];
const ownerSteps = [
  { icon: Building2, title: 'أضف عقارك', text: 'ارفع الصور وحدّد الموقع على الخريطة، وتُحسب المسافة لأقرب جامعة تلقائيًا.' },
  { icon: ShieldCheck, title: 'نراجعه قبل النشر', text: 'يراجع فريقنا كل إعلان للتأكد من وضوحه وصحته، ثم يظهر لآلاف الطلاب.' },
  { icon: Users, title: 'استقبل الطلبات', text: 'تصلك طلبات الطلاب ورسائلهم في مكان واحد، وتوافق على من يناسبك.' },
  { icon: DoorOpen, title: 'أدِر الإيجار بسهولة', text: 'سجّل الإيجار، مدّده أو أنهِه، وتابع الأماكن المتاحة في كل عقار.' },
];
const rentalModes = [
  { icon: Sofa, title: 'شقة كاملة', text: 'تؤجرها لطالب واحد أو مجموعة متفقة، وتريح دماغك من إدارة العدد.' },
  { icon: DoorOpen, title: 'بالغرفة', text: 'كل غرفة لطالب أو اثنين، والباقي يبقى متاحًا في الإعلان.' },
  { icon: BedDouble, title: 'بالسرير', text: 'مثالي لسكن المجموعات: ثمانية طلاب، لكل طالب سرير بسعره.' },
];

export default function Landing() {
  const navigate = useNavigate();
  const universities = useUniversities();
  const [selected, setSelected] = useState('');
  const [audience, setAudience] = useState<'student' | 'owner'>('student');
  const [counts, setCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!universities.length) return;
    Promise.all(universities.map((u) => propertiesApi.search({ university_id: u.id, limit: 1 }).then((page) => [u.id, page.meta?.total ?? 0] as const).catch(() => [u.id, 0] as const)))
      .then((entries) => setCounts(Object.fromEntries(entries)));
  }, [universities]);

  const go = () => navigate(selected ? `/search?university_id=${selected}&sort=distance` : '/search');
  const steps = audience === 'student' ? studentSteps : ownerSteps;

  return (
    <>
      {/* Hero */}
      <section className="pattern-star relative overflow-hidden bg-brand-800 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_10%,rgba(66,157,165,0.45),transparent_55%),radial-gradient(ellipse_at_90%_90%,rgba(245,173,47,0.16),transparent_45%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pb-28 lg:pt-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold text-sand-200 ring-1 ring-white/15"><span className="size-2 rounded-full bg-sand-400" />مجانية بالكامل · بدون عمولات</span>
            <h1 className="anim-rise mt-6 text-[44px] font-bold leading-[1.18] sm:text-[58px]">سكنك القادم على بعد <span className="text-sand-300">خطوات</span> من جامعتك</h1>
            <p className="anim-rise mt-5 max-w-xl text-lg leading-9 text-brand-100" style={{ animationDelay: '80ms' }}>شقق وغرف وأسرّة للطلاب قريبة من خمس جامعات في القاهرة الكبرى، مع المسافة الحقيقية على الخريطة وإعلانات يراجعها فريقنا قبل النشر.</p>
            <div className="anim-rise mt-8 flex flex-col gap-3 rounded-3xl bg-white p-3 shadow-pop sm:flex-row sm:items-center" style={{ animationDelay: '160ms' }}>
              <div className="flex-1 text-ink-900">
                <Select aria-label="اختر جامعتك" value={selected} onChange={(event) => setSelected(event.target.value)} className="h-13 border-0 bg-ink-50 text-base font-medium">
                  <option value="">كل الجامعات الخمس</option>
                  {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              </div>
              <Button variant="accent" size="lg" onClick={go}><Search size={20} />ابحث عن سكن</Button>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-7 gap-y-2 text-sm text-brand-100">
              <span className="inline-flex items-center gap-2"><BadgeCheck size={17} className="text-sand-300" />مراجعة يدوية لكل إعلان</span>
              <span className="inline-flex items-center gap-2"><Star size={17} className="text-sand-300" />تقييمات متبادلة بعد الإيجار</span>
              <span className="inline-flex items-center gap-2"><ShieldCheck size={17} className="text-sand-300" />رقمك لا يظهر لغير الموثقين</span>
            </div>
          </div>
          <div className="hidden lg:block"><HeroMap className="w-full drop-shadow-2xl" /></div>
        </div>
      </section>

      {/* Universities */}
      <section className="mx-auto -mt-10 max-w-7xl px-4 sm:px-6" aria-labelledby="unis">
        <h2 id="unis" className="sr-only">الجامعات المدعومة</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {universities.map((u, index) => (
            <Link key={u.id} to={`/search?university_id=${u.id}&sort=distance`} className="anim-rise group rounded-2xl border border-ink-200/70 bg-white p-5 shadow-card transition hover:-translate-y-1 hover:shadow-lift" style={{ animationDelay: `${index * 60}ms` }}>
              <span className="mb-3 grid size-11 place-items-center rounded-xl bg-sand-100 text-xl">🎓</span>
              <h3 className="font-display text-lg font-bold leading-snug text-ink-900">{u.name}</h3>
              <p className="mt-1 text-sm text-ink-500">{counts[u.id] ? `${num(counts[u.id])} عقار قريب` : u.city}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 transition group-hover:gap-2">اعرض القريب منها<ArrowLeft size={15} /></span>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-24 sm:px-6">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-5">
          <div><p className="text-sm font-bold text-sand-600">كيف تعمل المنصة</p><h2 className="mt-1 text-[34px] font-bold leading-tight text-ink-900">أربع خطوات وتنتهي رحلة البحث</h2></div>
          <Segmented value={audience} onChange={setAudience} options={[{ value: 'student', label: 'للطلاب' }, { value: 'owner', label: 'للملاك' }]} />
        </div>
        <ol className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title} className="relative rounded-3xl border border-ink-200/70 bg-white p-6 shadow-card">
              <span className="absolute -top-3 end-6 rounded-full bg-brand-700 px-3 py-0.5 text-sm font-bold text-white">{num(index + 1)}</span>
              <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><step.icon size={24} /></span>
              <h3 className="text-lg font-bold text-ink-900">{step.title}</h3>
              <p className="mt-2 text-[15px] leading-7 text-ink-600">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Flexible rental */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <div className="overflow-hidden rounded-[32px] bg-brand-900 text-white">
          <div className="pattern-star grid gap-10 p-8 sm:p-12 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-sm font-bold text-sand-300">مرونة في التأجير</p>
              <h2 className="mt-2 text-[34px] font-bold leading-tight">الطلاب يسكنون كمجموعة، والمنصة تفهم ذلك</h2>
              <p className="mt-4 text-[17px] leading-8 text-brand-100">يختار المالك كيف يؤجر عقاره، لطالب واحد يريح باله، أو لعدة طلاب لكل منهم سريره أو غرفته. والمنصة تتابع الأماكن المتاحة تلقائيًا.</p>
              <LinkButton to="/register?role=owner" variant="accent" className="mt-7">أضف عقارك الآن<ArrowLeft size={18} /></LinkButton>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {rentalModes.map((mode) => (
                <div key={mode.title} className="rounded-2xl bg-white/[0.08] p-5 ring-1 ring-white/10">
                  <mode.icon className="mb-3 text-sand-300" size={28} />
                  <h3 className="text-lg font-bold">{mode.title}</h3>
                  <p className="mt-1.5 text-sm leading-7 text-brand-100">{mode.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Community */}
      <section className="mx-auto mt-24 grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2">
        <div>
          <p className="text-sm font-bold text-sand-600">مجتمع حُجرة</p>
          <h2 className="mt-1 text-[34px] font-bold leading-tight text-ink-900">معك شقة وتبحث عن زملاء؟ أو تبحث مع أصحابك؟</h2>
          <p className="mt-4 text-[17px] leading-8 text-ink-600">انشر طلبك في المجتمع. الطالب الذي استأجر شقة ويريد من يشاركه يجد زملاءه، ومجموعة الأصدقاء التي لم تجد شقة تجد المالك المناسب، وأصحاب العقارات بنظام الأفراد يتواصلون مع الطلاب مباشرة.</p>
          <div className="mt-6 flex flex-wrap gap-3"><LinkButton to="/community">استكشف المجتمع</LinkButton><LinkButton to="/register" variant="secondary">أنشئ حسابًا مجانيًا</LinkButton></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { t: 'عندي شقة وأريد زملاء', d: 'انشر عدد الأماكن وحصة كل فرد من الإيجار.', tone: 'bg-brand-50' },
            { t: 'نحن مجموعة نبحث عن سكن', d: 'حدّد حجم مجموعتك وميزانيتك وجامعتك.', tone: 'bg-sand-50' },
            { t: 'أنا مالك بنظام أفراد', d: 'تصفح طلبات الطلاب وراسل من يناسب عقارك.', tone: 'bg-ok-50' },
            { t: 'تواصل آمن', d: 'رقمك مخفي افتراضيًا، والمراسلة داخل المنصة.', tone: 'bg-ink-100' },
          ].map((card) => (<div key={card.t} className={cx('rounded-2xl p-5', card.tone)}><h3 className="font-bold text-ink-900">{card.t}</h3><p className="mt-1.5 text-sm leading-7 text-ink-600">{card.d}</p></div>))}
        </div>
      </section>

      {/* Trust */}
      <section className="mx-auto mt-24 max-w-7xl px-4 sm:px-6">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            { icon: ShieldCheck, t: 'مراجعة قبل النشر', d: 'لا يظهر أي إعلان قبل أن يراجعه فريق الإدارة، وأي تعديل جوهري يُراجع من جديد.' },
            { icon: UserRoundCheck, t: 'ملاك موثّقون', d: 'يمكن للمالك طلب التوثيق، وتظهر شارة «مالك موثّق» على إعلاناته بعد تحققنا منه.' },
            { icon: Star, t: 'تقييمات صادقة', d: 'لا يُقيّم إلا من سكن فعلًا، والتقييم متبادل ومخفي حتى يكتب الطرفان رأيهما.' },
          ].map((item) => (
            <div key={item.t} className="rounded-3xl border border-ink-200/70 bg-white p-7 shadow-card">
              <item.icon className="mb-4 text-brand-600" size={30} />
              <h3 className="text-xl font-bold text-ink-900">{item.t}</h3>
              <p className="mt-2 leading-8 text-ink-600">{item.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Owners CTA */}
      <section id="owners" className="mx-auto mt-24 max-w-7xl scroll-mt-24 px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-[32px] bg-sand-400 p-8 text-ink-950 sm:p-14">
          <div className="pointer-events-none absolute -start-16 -top-16 size-72 rounded-full bg-sand-300/70" />
          <div className="relative max-w-2xl">
            <h2 className="text-[36px] font-bold leading-tight">عندك عقار قريب من جامعة؟</h2>
            <p className="mt-3 text-lg leading-8 text-ink-800">أضفه مجانًا، وصل لطلاب يبحثون عنه الآن، وأدِر الطلبات والإيجارات من لوحة واحدة.</p>
            <div className="mt-7 flex flex-wrap gap-3"><LinkButton to="/register?role=owner" size="lg" className="bg-ink-950 text-white hover:bg-ink-800">سجّل كمالك</LinkButton><LinkButton to="/search" size="lg" variant="secondary" className="border-ink-950/20 bg-white/60">تصفح العقارات</LinkButton></div>
          </div>
        </div>
      </section>
    </>
  );
}
