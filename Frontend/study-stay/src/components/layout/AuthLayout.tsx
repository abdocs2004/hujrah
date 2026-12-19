import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, MapPinned, Users } from 'lucide-react';
import { Logo } from './Logo';
import { HeroMap } from '../illustrations/HeroMap';

export const AuthLayout = ({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) => (
  <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
    <section className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
      <Logo />
      <div className="mx-auto my-auto w-full max-w-[460px] py-10">
        <h1 className="text-[34px] font-bold leading-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-2 text-[15px] leading-7 text-ink-500">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-8 text-center text-[15px] text-ink-600">{footer}</div>}
      </div>
      <p className="text-center text-xs text-ink-400"><Link to="/terms" className="hover:text-ink-700">الشروط</Link> · <Link to="/privacy" className="hover:text-ink-700">الخصوصية</Link> · <Link to="/support" className="hover:text-ink-700">المساعدة</Link></p>
    </section>
    <aside className="pattern-star relative hidden overflow-hidden bg-brand-800 lg:block">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(66,157,165,0.35),transparent_55%)]" />
      <div className="relative flex h-full flex-col justify-between p-12 text-white">
        <div>
          <h2 className="max-w-md text-[40px] font-bold leading-[1.25]">سكنك القادم على بعد <span className="text-sand-300">خطوات</span> من جامعتك</h2>
          <p className="mt-4 max-w-md text-lg leading-8 text-brand-100">شقق وأسرّة مراجَعة يدويًا، مع المسافة الحقيقية من كل جامعة على الخريطة.</p>
        </div>
        <HeroMap className="mx-auto my-6 w-full max-w-[520px]" />
        <ul className="grid gap-3 text-[15px] text-brand-50">
          <li className="flex items-center gap-3"><MapPinned className="text-sand-300" size={20} />المسافة تُحسب من موقع الشقة على الخريطة</li>
          <li className="flex items-center gap-3"><ShieldCheck className="text-sand-300" size={20} />كل إعلان يراجعه فريقنا قبل أن يظهر</li>
          <li className="flex items-center gap-3"><Users className="text-sand-300" size={20} />مجتمع للطلاب الباحثين عن زملاء سكن</li>
        </ul>
      </div>
    </aside>
  </div>
);
