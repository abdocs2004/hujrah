import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, BadgeCheck, Bookmark, ClipboardList, FileClock, Flag, Heart, Home, KeyRound, LayoutDashboard, LogOut, Mail, MessagesSquare,
  MoreHorizontal, ScrollText, Search, Settings, ShieldAlert, Star, Users, Building2, X, LifeBuoy, Landmark, PlusCircle, UserCog, MessageCircleWarning,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { adminApi, chatApi, notificationsApi, rentalsApi } from '../../services/endpoints';
import { getSocket } from '../../services/socket';
import { Logo } from './Logo';
import { Alert, Avatar, Badge, LinkButton } from '../ui';
import { cx } from '../../lib/cx';
import type { Role } from '../../types';

type Icon = ComponentType<{ size?: number; className?: string }>;
interface NavItem { to: string; label: string; icon: Icon; badge?: keyof Badges; end?: boolean; primary?: boolean }
interface Badges { notifications: number; messages: number; rentals: number; requests: number; adminProperties: number; adminReports: number; adminVerification: number }
const emptyBadges: Badges = { notifications: 0, messages: 0, rentals: 0, requests: 0, adminProperties: 0, adminReports: 0, adminVerification: 0 };

const NAV: Record<Role, NavItem[]> = {
  student: [
    { to: '/student', label: 'الرئيسية', icon: Home, end: true, primary: true },
    { to: '/search', label: 'ابحث عن سكن', icon: Search, primary: true },
    { to: '/community', label: 'المجتمع', icon: Users, primary: true },
    { to: '/messages', label: 'الرسائل', icon: MessagesSquare, badge: 'messages', primary: true },
    { to: '/rentals', label: 'إيجاراتي', icon: KeyRound, badge: 'rentals' },
    { to: '/student/requests', label: 'طلباتي ومنشوراتي', icon: ClipboardList },
    { to: '/student/favorites', label: 'المفضلة', icon: Heart },
  ],
  owner: [
    { to: '/owner', label: 'لوحة التحكم', icon: LayoutDashboard, end: true, primary: true },
    { to: '/owner/properties', label: 'عقاراتي', icon: Building2, primary: true },
    { to: '/owner/requests', label: 'طلبات الإيجار', icon: ClipboardList, badge: 'requests', primary: true },
    { to: '/messages', label: 'الرسائل', icon: MessagesSquare, badge: 'messages', primary: true },
    { to: '/rentals', label: 'الإيجارات', icon: KeyRound, badge: 'rentals' },
    { to: '/community', label: 'طلبات الطلاب', icon: Users },
    { to: '/owner/saved', label: 'منشورات محفوظة', icon: Bookmark },
    { to: '/owner/properties/new', label: 'إضافة عقار', icon: PlusCircle },
  ],
  admin: [
    { to: '/admin', label: 'نظرة عامة', icon: LayoutDashboard, end: true, primary: true },
    { to: '/admin/properties', label: 'مراجعة العقارات', icon: Building2, badge: 'adminProperties', primary: true },
    { to: '/admin/reports', label: 'البلاغات', icon: Flag, badge: 'adminReports', primary: true },
    { to: '/admin/users', label: 'المستخدمون', icon: UserCog, primary: true },
    { to: '/admin/verification', label: 'التوثيق', icon: BadgeCheck, badge: 'adminVerification' },
    { to: '/admin/posts', label: 'المنشورات', icon: ScrollText },
    { to: '/admin/reviews', label: 'التقييمات', icon: Star },
    { to: '/admin/rentals', label: 'الإيجارات', icon: KeyRound },
    { to: '/admin/conversations', label: 'مراجعة المحادثات', icon: MessageCircleWarning },
    { to: '/admin/universities', label: 'الجامعات', icon: Landmark },
    { to: '/admin/audit', label: 'سجل الإجراءات', icon: FileClock },
    { to: '/admin/emails', label: 'طابور البريد', icon: Mail },
  ],
};
const ROLE_LABEL: Record<Role, string> = { student: 'حساب طالب', owner: 'حساب مالك', admin: 'إدارة المنصة' };

const useBadges = (role: Role | undefined) => {
  const [badges, setBadges] = useState<Badges>(emptyBadges);
  const location = useLocation();
  const toast = useToast();

  const load = useCallback(async () => {
    if (!role) return;
    const next = { ...emptyBadges };
    const tasks: Array<Promise<void>> = [
      notificationsApi.unread().then((value) => { next.notifications = value; }).catch(() => undefined),
    ];
    if (role !== 'admin') {
      tasks.push(chatApi.conversations().then((list) => { next.messages = list.reduce((sum, item) => sum + Number(item.unread_count || 0), 0); }).catch(() => undefined));
      tasks.push(rentalsApi.pendingCount().then((count) => { next.rentals = count; }).catch(() => undefined));
    }
    if (role === 'owner') tasks.push(rentalsApi.incomingRequests({ status: 'pending' }).then((list) => { next.requests = list.length; }).catch(() => undefined));
    if (role === 'admin') {
      tasks.push(adminApi.stats().then((stats) => {
        next.adminProperties = Number(stats.properties.pending_properties);
        next.adminReports = Number(stats.reports.pending_reports);
        next.adminVerification = Number(stats.moderation.pending_verifications);
      }).catch(() => undefined));
    }
    await Promise.all(tasks);
    setBadges(next);
  }, [role]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 250);
    return () => window.clearTimeout(timer);
  }, [load, location.pathname]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const onNotification = (payload: { title?: string; link?: string | null }) => {
      setBadges((current) => ({ ...current, notifications: current.notifications + 1 }));
      if (payload?.title) toast.info(payload.title);
    };
    const onUnread = (payload: { unread_count?: number }) => {
      if (typeof payload?.unread_count === 'number') setBadges((current) => ({ ...current, notifications: payload.unread_count as number }));
    };
    const onMessage = () => { void load(); };
    socket.on('new_notification', onNotification);
    socket.on('unread_count', onUnread);
    socket.on('new_message', onMessage);
    socket.on('new_message_notification', onMessage);
    return () => { socket.off('new_notification', onNotification); socket.off('unread_count', onUnread); socket.off('new_message', onMessage); socket.off('new_message_notification', onMessage); };
  }, [load, toast]);

  return badges;
};

const NavBadge = ({ value }: { value: number }) => (value > 0 ? <span className="ms-auto grid min-w-5 place-items-center rounded-full bg-sand-400 px-1.5 text-[11px] font-bold leading-5 text-ink-950">{value > 99 ? '٩٩+' : value.toLocaleString('ar-EG')}</span> : null);

export const AppShell = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sheet, setSheet] = useState(false);
  const role = user?.role as Role;
  const badges = useBadges(role);
  const items = useMemo(() => NAV[role] ?? [], [role]);

  useEffect(() => { setSheet(false); }, [location.pathname]);

  const primary = useMemo(() => items.filter((item) => item.primary).slice(0, 4), [items]);
  const logout = () => { signOut(); navigate('/'); };
  if (!user) return null;

  const needsVerify = !user.email_verified;
  const needsPhone = user.role === 'owner' && !user.phone;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[280px_1fr]">
      {/* Sidebar */}
      <aside className="pattern-star sticky top-0 hidden h-screen flex-col bg-brand-900 text-brand-100 lg:flex">
        <div className="px-6 pb-4 pt-7"><Logo light to={role === 'admin' ? '/admin' : role === 'owner' ? '/owner' : '/student'} /></div>
        <div className="mx-4 mb-3 flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3">
          <Avatar name={user.name} src={user.profile_image} size={42} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{user.name}</p>
            <p className="flex items-center gap-1 text-xs text-brand-200">{ROLE_LABEL[role]}{user.verification_status === 'verified' && <BadgeCheck size={13} className="text-sand-300" />}</p>
          </div>
        </div>
        <nav className="no-scrollbar flex-1 space-y-0.5 overflow-y-auto px-3 py-2" aria-label="القائمة الجانبية">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition', isActive ? 'bg-white text-brand-900 shadow-sm' : 'text-brand-100 hover:bg-white/10')}>
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.badge && <NavBadge value={badges[item.badge]} />}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-0.5 border-t border-white/10 p-3">
          <NavLink to="/notifications" className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium', isActive ? 'bg-white text-brand-900' : 'text-brand-100 hover:bg-white/10')}><Bell size={19} />الإشعارات<NavBadge value={badges.notifications} /></NavLink>
          <NavLink to="/settings" className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium', isActive ? 'bg-white text-brand-900' : 'text-brand-100 hover:bg-white/10')}><Settings size={19} />الإعدادات</NavLink>
          <NavLink to="/support" className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium text-brand-100 hover:bg-white/10"><LifeBuoy size={19} />المساعدة</NavLink>
          <button type="button" onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium text-brand-100 hover:bg-white/10"><LogOut size={19} />تسجيل الخروج</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3 lg:hidden"><Logo to={role === 'admin' ? '/admin' : role === 'owner' ? '/owner' : '/student'} /></div>
          <div className="hidden lg:block">
            {role === 'student' && <LinkButton to="/search" variant="soft" size="sm"><Search size={16} />ابحث عن سكن قريب من جامعتك</LinkButton>}
            {role === 'owner' && <LinkButton to="/owner/properties/new" variant="soft" size="sm"><PlusCircle size={16} />إضافة عقار جديد</LinkButton>}
            {role === 'admin' && <Badge tone="info"><ShieldAlert size={13} />وضع الإدارة</Badge>}
          </div>
          <div className="flex items-center gap-1.5">
            <Link to="/notifications" className="relative grid size-10 place-items-center rounded-xl text-ink-600 hover:bg-ink-100" aria-label={`الإشعارات${badges.notifications ? `، ${badges.notifications} جديد` : ''}`}>
              <Bell size={21} />
              {badges.notifications > 0 && <span className="absolute end-1.5 top-1.5 size-2.5 rounded-full bg-bad-600 ring-2 ring-white" />}
            </Link>
            <Link to="/settings" className="rounded-full ring-2 ring-transparent transition hover:ring-brand-200" aria-label="الإعدادات"><Avatar name={user.name} src={user.profile_image} size={36} /></Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12 lg:pt-8">
          {needsVerify && (
            <div className="mb-5"><Alert tone="warn" title="فعّل بريدك الإلكتروني لتستخدم كل مزايا المنصة" action={<LinkButton to="/verify-email" size="sm" variant="accent">تفعيل الآن</LinkButton>}>
              حتى تفعّل البريد لا يمكنك المراسلة أو النشر أو إرسال الطلبات.</Alert></div>
          )}
          {!needsVerify && needsPhone && (
            <div className="mb-5"><Alert tone="info" title="أضف رقم هاتفك" action={<LinkButton to="/settings" size="sm">إضافة</LinkButton>}>رقم الهاتف مطلوب قبل نشر أي عقار، ويظهر للطلاب الموثقين فقط.</Alert></div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 backdrop-blur-xl lg:hidden" aria-label="التنقل السفلي">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {primary.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className={({ isActive }) => cx('relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold', isActive ? 'text-brand-700' : 'text-ink-500')}>
                {({ isActive }) => (
                  <>
                    <span className={cx('relative grid h-7 w-12 place-items-center rounded-full transition', isActive && 'bg-brand-100')}>
                      <item.icon size={21} />
                      {item.badge && badges[item.badge] > 0 && <span className="absolute -end-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-sand-400 px-1 text-[10px] font-bold text-ink-950">{badges[item.badge].toLocaleString('ar-EG')}</span>}
                    </span>
                    {item.label.length > 11 ? item.label.split(' ')[0] : item.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setSheet(true)} className="flex w-full flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold text-ink-500">
              <span className="grid h-7 w-12 place-items-center"><MoreHorizontal size={21} /></span>المزيد
            </button>
          </li>
        </ul>
      </nav>

      {sheet && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="القائمة">
          <div className="absolute inset-0 bg-ink-950/55" onClick={() => setSheet(false)} />
          <div className="anim-rise absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3"><Avatar name={user.name} src={user.profile_image} size={44} /><div><p className="font-bold text-ink-900">{user.name}</p><p className="text-xs text-ink-500">{ROLE_LABEL[role]}</p></div></div>
              <button type="button" onClick={() => setSheet(false)} className="grid size-10 place-items-center rounded-xl hover:bg-ink-100" aria-label="إغلاق"><X size={22} /></button>
            </div>
            <ul className="grid grid-cols-2 gap-2.5">
              {[...items, { to: '/notifications', label: 'الإشعارات', icon: Bell, badge: 'notifications' as const }, { to: '/settings', label: 'الإعدادات', icon: Settings }, { to: '/support', label: 'المساعدة', icon: LifeBuoy }].map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} className={({ isActive }) => cx('flex items-center gap-2.5 rounded-2xl border p-3.5 text-sm font-semibold', isActive ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-700')}>
                    <item.icon size={19} /><span className="flex-1">{item.label}</span>{'badge' in item && item.badge && <NavBadge value={badges[item.badge as keyof Badges]} />}
                  </NavLink>
                </li>
              ))}
            </ul>
            <button type="button" onClick={logout} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-bad-50 py-3.5 font-semibold text-bad-700"><LogOut size={18} />تسجيل الخروج</button>
          </div>
        </div>
      )}
    </div>
  );
};
