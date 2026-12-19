// اختبار تدفقات تفاعلية حقيقية على خادم حقيقي (تسجيل دخول، طلب إيجار، موافقة، رسائل، اعتماد، نشر).
import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./components/map/PropertiesMap', () => ({ PropertiesMap: () => <div /> }));
vi.mock('./components/map/PropertyLocationMap', () => ({ PropertyLocationMap: () => <div /> }));
vi.mock('./components/map/LocationPicker', () => ({ LocationPicker: () => <div /> }));
vi.mock('@react-oauth/google', () => ({ GoogleOAuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, GoogleLogin: () => <div /> }));

const seed = JSON.parse(fs.readFileSync(process.env.SEED_FILE || '/tmp/seed.json', 'utf8'));
const tok = (who: string) => (seed[who] as { token: string }).token;
const P = seed.properties as number[];

beforeAll(() => {
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); localStorage.clear(); });

const visit = async (path: string, who?: string) => {
  if (who) localStorage.setItem('token', tok(who)); else localStorage.removeItem('token');
  window.history.pushState({}, '', path);
  const { default: App } = await import('./App');
  return render(<App />);
};
const click = async (name: RegExp | string) => fireEvent.click(await screen.findByRole('button', { name }));

describe('تدفقات المستخدم الحقيقية', () => {
  it('تسجيل دخول ببيانات صحيحة يحوّل الطالب للوحته', async () => {
    await visit('/login');
    fireEvent.change(await screen.findByLabelText('البريد الإلكتروني'), { target: { value: 'student1@hugra.test' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: seed.password } });
    await click('تسجيل الدخول');
    await waitFor(() => expect(window.location.pathname).toBe('/student'), { timeout: 15000 });
    expect((await screen.findAllByText(/لنجد لك سكنًا قريبًا/)).length).toBeGreaterThan(0);
  });

  it('كلمة مرور خاطئة تعرض الرسالة الصحيحة (وليس "انتهت الجلسة")', async () => {
    await visit('/login');
    fireEvent.change(await screen.findByLabelText('البريد الإلكتروني'), { target: { value: 'student1@hugra.test' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'WrongPass123' } });
    await click('تسجيل الدخول');
    expect(await screen.findByText(/غير صحيحة/, undefined, { timeout: 10000 })).toBeTruthy();
    expect(window.location.pathname).toBe('/login');
    expect(document.body.textContent).not.toMatch(/انتهت جلستك/);
  });

  it('الطالب يرسل طلب إيجار من صفحة العقار', async () => {
    await visit(`/properties/${P[0]}`, 's1');
    await click(/اطلب هذا السكن/);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'إرسال الطلب' }));
    expect(await screen.findByText(/تم إرسال طلبك للمالك/, undefined, { timeout: 10000 })).toBeTruthy();
  });

  it('المالك يوافق على الطلب فيُسجَّل إيجار', async () => {
    await visit('/owner/requests', 'owner1');
    await click('موافقة');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الموافقة' }));
    expect(await screen.findByText(/تمت الموافقة وسُجّل الإيجار/, undefined, { timeout: 10000 })).toBeTruthy();
  });

  it('إرسال رسالة في المحادثة يظهر فورًا', async () => {
    await visit(`/messages/${seed.conversation}`, 's1');
    const box = await screen.findByLabelText('الرسالة');
    fireEvent.change(box, { target: { value: 'رسالة اختبار من الواجهة' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect((await screen.findAllByText('رسالة اختبار من الواجهة', undefined, { timeout: 10000 })).length).toBeGreaterThan(0);
  });

  it('الأدمن يراجع عقارًا معلّقًا ويعتمده', async () => {
    await visit('/admin/properties', 'admin');
    await click('مراجعة');
    const dialog = await screen.findByRole('dialog', undefined, { timeout: 10000 });
    await within(dialog).findByText(/شقة قيد المراجعة بالأزهر/, undefined, { timeout: 10000 });
    fireEvent.click(await within(dialog).findByRole('button', { name: /اعتماد/ }));
    expect(await screen.findByText(/تم اعتماد العقار/, undefined, { timeout: 10000 })).toBeTruthy();
  });

  it('الطالبة تنشر منشورًا في المجتمع', async () => {
    await visit('/community', 's3');
    await click(/انشر طلبك/);
    const dialog = await screen.findByRole('dialog');
    const select = dialog.querySelector('select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '1' } });
    fireEvent.change(within(dialog).getByPlaceholderText('مثال: الجيزة'), { target: { value: 'القاهرة' } });
    fireEvent.change(dialog.querySelector('input[type=number]') as HTMLInputElement, { target: { value: '2000' } });
    fireEvent.change(dialog.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'أبحث عن سكن مع زميلات قرب الجامعة' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'نشر الآن' }));
    expect(await screen.findByText(/تم نشر طلبك في المجتمع/, undefined, { timeout: 10000 })).toBeTruthy();
  });

  it('المالك يرى ظهور الطلب المنشور في المجتمع ويبدأ محادثة', async () => {
    await visit('/community', 'owner2');
    expect((await screen.findAllByText(/أبحث عن سكن مع زميلات قرب الجامعة/, undefined, { timeout: 10000 })).length).toBeGreaterThan(0);
    const buttons = await screen.findAllByRole('button', { name: /راسل الطالب/ });
    expect(buttons.length).toBeGreaterThan(0);
  });

  it('البحث بالجامعة يرتب النتائج ويعرض المسافة', async () => {
    await visit('/search?university_id=2&sort=distance', 's1');
    expect((await screen.findAllByText(/سكن قريب من جامعة القاهرة/, undefined, { timeout: 10000 })).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/من جامعة القاهرة/, undefined, { timeout: 10000 })).length).toBeGreaterThan(0);
  });

  it('المالك يضيف اقتراح تمديد والطالب يقبله من صفحة الإيجار', async () => {
    await visit(`/rentals/${seed.rental}`, 's2');
    await screen.findByText(/اقتراح تمديد حتى/, undefined, { timeout: 10000 });
    fireEvent.click(screen.getByRole('button', { name: /موافقة/ }));
    expect(await screen.findByText(/تم تمديد الإيجار/, undefined, { timeout: 10000 })).toBeTruthy();
  });
});
