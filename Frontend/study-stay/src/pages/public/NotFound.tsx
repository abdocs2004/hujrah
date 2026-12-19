import { LinkButton } from '../../components/ui';

export default function NotFound() {
  return (
    <div className="grid min-h-[70vh] place-items-center px-4 text-center">
      <div>
        <p className="font-display text-[110px] font-bold leading-none text-brand-700">٤٠٤</p>
        <h1 className="mt-2 text-3xl font-bold text-ink-900">الصفحة غير موجودة</h1>
        <p className="mx-auto mt-3 max-w-md text-ink-500">ربما تغيّر الرابط أو أُزيلت الصفحة. يمكنك العودة للرئيسية أو البحث عن سكن.</p>
        <div className="mt-7 flex justify-center gap-3"><LinkButton to="/">الرئيسية</LinkButton><LinkButton to="/search" variant="secondary">ابحث عن سكن</LinkButton></div>
      </div>
    </div>
  );
}
