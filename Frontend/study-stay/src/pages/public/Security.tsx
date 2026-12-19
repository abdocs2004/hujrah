import { ShieldAlert, Eye, MessageSquareWarning, Banknote, Flag } from 'lucide-react';
import { DocPage } from '../../components/common/Doc';

const tips = [
  { icon: Eye, t: 'عاين السكن بنفسك', d: 'لا نجري معاينة ميدانية للعقارات. زر السكن قبل الاتفاق، وتأكد أنه مطابق للصور والوصف.' },
  { icon: Banknote, t: 'لا تدفع قبل المعاينة', d: 'المنصة لا تستقبل أي مدفوعات. أي طلب لتحويل مبلغ قبل رؤية السكن وتوقيع اتفاق واضح فهو علامة خطر.' },
  { icon: MessageSquareWarning, t: 'ابقَ داخل المحادثات', d: 'تواصل عبر رسائل المنصة، وتجاهل من يطلب نقل الحديث فورًا لتطبيقات أخرى مع إلحاح على التحويل.' },
  { icon: ShieldAlert, t: 'احذر العروض الأرخص من المعتاد', d: 'السعر المنخفض جدًا مع عجلة في الحجز نمط شائع في الاحتيال. قارن بأسعار المنطقة.' },
  { icon: Flag, t: 'بلّغ فورًا', d: 'استخدم زر «إبلاغ» في الإعلان أو المنشور أو الملف الشخصي، وسنراجعه. يمكنك أيضًا حظر أي مستخدم من المحادثة.' },
];

export default function Security() {
  return (
    <DocPage title="نصائح الأمان" subtitle="خطوات بسيطة تحميك أثناء البحث عن سكنك والتعامل مع الآخرين.">
      <div className="grid gap-4">
        {tips.map((tip) => (
          <div key={tip.t} className="flex gap-4 rounded-2xl border border-ink-200/70 bg-white p-5 shadow-card">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700"><tip.icon size={24} /></span>
            <div><h2 className="text-lg font-bold text-ink-900">{tip.t}</h2><p className="mt-1 leading-8 text-ink-600">{tip.d}</p></div>
          </div>
        ))}
      </div>
    </DocPage>
  );
}
