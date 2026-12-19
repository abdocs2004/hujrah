// اختبار دخان: يشغّل الواجهة كاملة على خادم حقيقي ببيانات تجريبية لكل دور، ويتحقق من خلوّ الصفحات من أخطاء وقت التشغيل.
import fs from 'node:fs';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./components/map/PropertiesMap', () => ({ PropertiesMap: () => <div data-testid="map" /> }));
vi.mock('./components/map/PropertyLocationMap', () => ({ PropertyLocationMap: () => <div data-testid="map" /> }));
vi.mock('./components/map/LocationPicker', () => ({ LocationPicker: () => <div data-testid="picker" /> }));
vi.mock('@react-oauth/google', () => ({ GoogleOAuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, GoogleLogin: () => <div /> }));

const seed = JSON.parse(fs.readFileSync(process.env.SEED_FILE || '/tmp/seed.json', 'utf8'));
const FATAL = /(Cannot read|is not a function|Objects are not valid|Maximum update depth|Invalid hook|is not defined|undefined is not|Rendered more hooks)/;
let errors: string[] = [];

beforeAll(() => {
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => undefined;
  vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args.map(String).join(' ')); });
});
afterEach(() => { cleanup(); localStorage.clear(); errors = []; });

const visit = async (path: string, token?: string) => {
  if (token) localStorage.setItem('token', token); else localStorage.removeItem('token');
  window.history.pushState({}, '', path);
  const { default: App } = await import('./App');
  return render(<App />);
};
const noFatal = () => expect(errors.filter((message) => FATAL.test(message)), errors.join('\n')).toEqual([]);

const P = seed.properties as number[];
const cases: Array<{ name: string; who?: string; path: string; text: RegExp }> = [
  { name: 'الرئيسية', path: '/', text: /سكنك القادم على بعد/ },
  { name: 'من نحن', path: '/about', text: /لماذا حُجرة/ },
  { name: 'الشروط', path: '/terms', text: /طبيعة المنصة/ },
  { name: 'الخصوصية', path: '/privacy', text: /مراجعة الإدارة للمحادثات/ },
  { name: 'الأمان', path: '/security', text: /عاين السكن بنفسك/ },
  { name: 'المساعدة', path: '/support', text: /هل استخدام المنصة مجاني/ },
  { name: 'تسجيل الدخول', path: '/login', text: /أهلًا بعودتك/ },
  { name: 'إنشاء حساب', path: '/register', text: /أنشئ حسابك المجاني/ },
  { name: 'نسيت كلمة المرور', path: '/forgot-password', text: /نسيت كلمة المرور/ },
  { name: 'البحث (زائر)', path: '/search?university_id=2', text: /سكن قريب من/ },
  { name: 'تفاصيل عقار (زائر)', path: `/properties/${P[0]}`, text: /شقة مفروشة قرب بوابة جامعة القاهرة/ },
  { name: '404', path: '/nope-nope', text: /الصفحة غير موجودة/ },

  { name: 'لوحة الطالب', who: 's1', path: '/student', text: /لنجد لك سكنًا قريبًا/ },
  { name: 'بحث الطالب', who: 's1', path: '/search', text: /ابحث عن سكنك/ },
  { name: 'تفاصيل عقار (طالب)', who: 's1', path: `/properties/${P[1]}`, text: /اطلب هذا السكن|راسل المالك/ },
  { name: 'المفضلة', who: 's1', path: '/student/favorites', text: /شقة مفروشة قرب بوابة جامعة القاهرة/ },
  { name: 'طلباتي', who: 's1', path: '/student/requests', text: /طلباتي ومنشوراتي/ },
  { name: 'المجتمع (طالب)', who: 's1', path: '/community', text: /انشر طلبك/ },
  { name: 'الرسائل', who: 's1', path: '/messages', text: /الرسائل/ },
  { name: 'محادثة', who: 's1', path: `/messages/${seed.conversation}`, text: /هل الشقة ما زالت متاحة/ },
  { name: 'إيجارات الطالب', who: 's2', path: '/rentals', text: /إيجاراتي/ },
  { name: 'تفاصيل إيجار', who: 's2', path: `/rentals/${seed.rental}`, text: /إدارة الإيجار|اقتراح تمديد/ },
  { name: 'إشعارات', who: 's1', path: '/notifications', text: /الإشعارات/ },
  { name: 'الإعدادات', who: 's1', path: '/settings', text: /الملف الشخصي/ },

  { name: 'لوحة المالك', who: 'owner1', path: '/owner', text: /لوحة تحكم عقاراتك/ },
  { name: 'عقارات المالك', who: 'owner1', path: '/owner/properties', text: /شقة مفروشة قرب بوابة جامعة القاهرة/ },
  { name: 'إضافة عقار', who: 'owner1', path: '/owner/properties/new', text: /إضافة عقار جديد/ },
  { name: 'تعديل عقار', who: 'owner1', path: `/owner/properties/${P[0]}/edit`, text: /تعديل العقار/ },
  { name: 'طلبات الإيجار الواردة', who: 'owner1', path: '/owner/requests', text: /طلبات الإيجار/ },
  { name: 'إيجارات المالك', who: 'owner1', path: '/rentals', text: /إيجارات عقاراتي/ },
  { name: 'منشورات محفوظة (مالك)', who: 'owner1', path: '/owner/saved', text: /منشورات محفوظة/ },
  { name: 'المجتمع (مالك)', who: 'owner1', path: '/community', text: /لأصحاب العقارات/ },

  { name: 'نظرة عامة (أدمن)', who: 'admin', path: '/admin', text: /نظرة عامة على المنصة/ },
  { name: 'مراجعة العقارات', who: 'admin', path: '/admin/properties', text: /مراجعة العقارات/ },
  { name: 'المستخدمون', who: 'admin', path: '/admin/users', text: /المستخدمون/ },
  { name: 'التوثيق', who: 'admin', path: '/admin/verification', text: /طلبات التوثيق/ },
  { name: 'البلاغات', who: 'admin', path: '/admin/reports', text: /البلاغات/ },
  { name: 'منشورات الأدمن', who: 'admin', path: '/admin/posts', text: /منشورات المجتمع/ },
  { name: 'تقييمات الأدمن', who: 'admin', path: '/admin/reviews', text: /التقييمات/ },
  { name: 'إيجارات الأدمن', who: 'admin', path: '/admin/rentals', text: /الإيجارات/ },
  { name: 'محادثات الأدمن', who: 'admin', path: '/admin/conversations', text: /مراجعة المحادثات/ },
  { name: 'الجامعات', who: 'admin', path: '/admin/universities', text: /الجامعات/ },
  { name: 'سجل الإجراءات', who: 'admin', path: '/admin/audit', text: /سجل الإجراءات/ },
  { name: 'طابور البريد', who: 'admin', path: '/admin/emails', text: /طابور البريد/ },
];

describe('اختبار دخان للواجهة على خادم حقيقي', () => {
  for (const item of cases) {
    it(item.name, async () => {
      await visit(item.path, item.who ? (seed[item.who] as { token: string }).token : undefined);
      await waitFor(() => expect(screen.getAllByText(item.text).length).toBeGreaterThan(0), { timeout: 15000 });
      // لا توجد رسائل فشل تحميل ظاهرة
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(document.body.textContent ?? '').not.toMatch(/تعذر تحميل|تعذر الاتصال/);
      noFatal();
    });
  }

  it('حماية الأدوار: الطالب لا يدخل لوحة الأدمن', async () => {
    await visit('/admin', (seed.s1 as { token: string }).token);
    await waitFor(() => expect(window.location.pathname).toBe('/student'), { timeout: 10000 });
  });
  it('زائر يطلب صفحة محمية فيُحوَّل لتسجيل الدخول', async () => {
    await visit('/rentals');
    await waitFor(() => expect(window.location.pathname).toBe('/login'), { timeout: 10000 });
  });
  it('روابط قديمة تُحوَّل: /owner/home و /favorites', async () => {
    await visit('/owner/home', (seed.owner1 as { token: string }).token);
    await waitFor(() => expect(window.location.pathname).toBe('/owner'), { timeout: 10000 });
    cleanup();
    await visit('/favorites', (seed.s1 as { token: string }).token);
    await waitFor(() => expect(window.location.pathname).toBe('/student/favorites'), { timeout: 10000 });
  });
});
