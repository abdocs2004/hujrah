import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth, homePathFor } from '../../context/AuthContext';
import { Logo } from './Logo';
import { LinkButton } from '../ui';
import { cx } from '../../lib/cx';

const links = [
  { to: '/search', label: 'ابحث عن سكن' },
  { to: '/#how', label: 'كيف تعمل المنصة' },
  { to: '/#owners', label: 'للملاك' },
  { to: '/support', label: 'المساعدة' },
];

export const PublicHeader = () => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-ink-200/70 bg-white/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
        <div className="flex items-center gap-10">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="التنقل الرئيسي">
            {links.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => cx('rounded-lg px-3.5 py-2 text-[15px] font-medium transition', isActive && !item.to.includes('#') ? 'text-brand-800' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900')}>{item.label}</NavLink>
            ))}
          </nav>
        </div>
        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <LinkButton to={homePathFor(user.role)} size="sm">لوحتي</LinkButton>
          ) : (
            <>
              <LinkButton to="/login" variant="ghost" size="sm">تسجيل الدخول</LinkButton>
              <LinkButton to="/register" size="sm">إنشاء حساب</LinkButton>
            </>
          )}
        </div>
        <button type="button" className="grid size-10 place-items-center rounded-xl text-ink-700 hover:bg-ink-100 md:hidden" onClick={() => setOpen((value) => !value)} aria-label="القائمة" aria-expanded={open}>
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      {open && (
        <div className="anim-rise border-t border-ink-100 bg-white px-4 pb-5 pt-3 md:hidden">
          <nav className="flex flex-col gap-1">
            {links.map((item) => (
              <Link key={item.to} to={item.to} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-base font-medium text-ink-800 hover:bg-ink-50">{item.label}</Link>
            ))}
          </nav>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {user ? <LinkButton to={homePathFor(user.role)} full className="col-span-2" onClick={() => setOpen(false)}>لوحتي</LinkButton> : (
              <>
                <LinkButton to="/login" variant="secondary" full onClick={() => setOpen(false)}>دخول</LinkButton>
                <LinkButton to="/register" full onClick={() => setOpen(false)}>إنشاء حساب</LinkButton>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export const PublicFooter = () => (
  <footer className="mt-24 bg-brand-950 text-brand-100">
    <div className="pattern-star">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-sm text-[15px] leading-8 text-brand-200">منصة مجانية تجمع طلاب الجامعات بملاك السكن القريب منهم، في خمس جامعات بالقاهرة الكبرى، بدون عمولات وبدون وسطاء.</p>
        </div>
        <div>
          <h3 className="mb-3 font-display text-lg font-bold text-white">المنصة</h3>
          <ul className="space-y-2 text-[15px]">
            <li><Link className="hover:text-sand-300" to="/search">ابحث عن سكن</Link></li>
            <li><Link className="hover:text-sand-300" to="/register">إنشاء حساب</Link></li>
            <li><Link className="hover:text-sand-300" to="/about">من نحن</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-display text-lg font-bold text-white">المساعدة</h3>
          <ul className="space-y-2 text-[15px]">
            <li><Link className="hover:text-sand-300" to="/support">مركز المساعدة</Link></li>
            <li><Link className="hover:text-sand-300" to="/security">نصائح الأمان</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-display text-lg font-bold text-white">القانونية</h3>
          <ul className="space-y-2 text-[15px]">
            <li><Link className="hover:text-sand-300" to="/terms">الشروط والأحكام</Link></li>
            <li><Link className="hover:text-sand-300" to="/privacy">سياسة الخصوصية</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-sm text-brand-300">© {new Date().getFullYear().toLocaleString('ar-EG', { useGrouping: false })} حُجرة. جميع الحقوق محفوظة.</div>
    </div>
  </footer>
);

export const PublicLayout = () => (
  <div className="flex min-h-screen flex-col">
    <PublicHeader />
    <main className="flex-1"><Outlet /></main>
    <PublicFooter />
  </div>
);
