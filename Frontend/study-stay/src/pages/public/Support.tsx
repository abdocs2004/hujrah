import { useState } from 'react';
import { ChevronDown, Mail } from 'lucide-react';
import { DocPage } from '../../components/common/Doc';
import { cx } from '../../lib/cx';

const supportEmail = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) || 'support@hugra.com';

const faqs = [
  { q: 'هل استخدام المنصة مجاني؟', a: 'نعم، مجاني بالكامل للطلاب والملاك، ولا نحصّل عمولات. المنصة لا تتعامل في أي مدفوعات، والاتفاق على الإيجار وسداده يتم مباشرة بين المالك والطالب.' },
  { q: 'كيف أنشئ حسابًا؟', a: 'اضغط «إنشاء حساب» واختر دورك (طالب أو مالك)، ثم سجّل ببريدك الإلكتروني وكلمة مرور وستصلك رسالة بكود التفعيل، أو سجّل بحسابك على Google مباشرة. لا نشترط بريدًا جامعيًا.' },
  { q: 'لماذا لا أستطيع المراسلة أو إرسال طلب؟', a: 'يجب تفعيل بريدك الإلكتروني أولًا. افتح صفحة «تفعيل البريد» وأدخل الكود المرسل إليك. إن لم يصل فاطلب إعادة الإرسال وتفقد مجلد الرسائل غير المرغوبة.' },
  { q: 'كيف تُحسب المسافة بين العقار والجامعة؟', a: 'يحدد المالك موقع العقار على الخريطة، فنحسب المسافة المستقيمة بينه وبين كل جامعة من الجامعات الخمس. العقار الأبعد من ١٥ كم عن أقرب جامعة لا يُقبل.' },
  { q: 'كيف أرسل طلب إيجار؟', a: 'من صفحة العقار اضغط «اطلب هذا السكن» وحدّد تاريخي البداية والنهاية وأرسل رسالة اختيارية للمالك. تصلك نتيجة الطلب في الإشعارات، وللمالك سبعة أيام للرد.' },
  { q: 'هل المنصة تعاين العقارات ميدانيًا؟', a: 'لا. يراجع فريقنا الإعلانات من بياناتها وصورها فقط، لذا عاين السكن بنفسك قبل الاتفاق.' },
  { q: 'كيف أضيف عقارًا (للملاك)؟', a: 'من «إضافة عقار» أدخل البيانات، وارفع من ٣ إلى ٨ صور، وحدّد الموقع على الخريطة. يراجع فريقنا الإعلان ثم يظهر للطلاب. لا بد من إضافة رقم هاتفك وتفعيل بريدك.' },
  { q: 'لماذا اختفى عقاري من البحث بعد انتهاء الإيجار؟', a: 'بعد انتهاء آخر إيجار يتحول العقار لحالة «يحتاج تحديثًا». حدّث بياناته وارفع صورًا جديدة وأعد إرساله للمراجعة، حتى يرى الطلاب معلومات حديثة دائمًا.' },
  { q: 'كيف أنهي الإيجار أو أمدده؟', a: 'من صفحة الإيجار (إيجاراتي). يمكن لأي طرف إنهاء الإيجار النشط مبكرًا مع ذكر السبب، أو اقتراح تمديده ليوافق عليه الطرف الآخر.' },
  { q: 'كيف أبلّغ عن إعلان أو مستخدم؟', a: 'في كل إعلان ومنشور وملف شخصي زر «إبلاغ». ويمكنك حظر مستخدم من المحادثة. تراجع الإدارة البلاغات وتتخذ الإجراء المناسب.' },
  { q: 'كيف أحذف حسابي؟', a: 'من الإعدادات ثم «منطقة الخطر». تُمسح بياناتك الشخصية، ولا يمكن الحذف أثناء وجود إيجار ساري أو معلق.' },
];

export default function Support() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <DocPage title="مركز المساعدة" subtitle="إجابات سريعة لأكثر الأسئلة شيوعًا. لم تجد ما تبحث عنه؟ راسلنا.">
      <div className="space-y-3">
        {faqs.map((item, index) => (
          <div key={item.q} className="overflow-hidden rounded-2xl border border-ink-200/70 bg-white shadow-card">
            <button type="button" onClick={() => setOpen(open === index ? null : index)} aria-expanded={open === index} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-[17px] font-bold text-ink-900">
              {item.q}<ChevronDown size={20} className={cx('shrink-0 text-ink-400 transition', open === index && 'rotate-180')} />
            </button>
            {open === index && <p className="anim-rise px-5 pb-5 leading-8 text-ink-600">{item.a}</p>}
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center gap-3 rounded-3xl bg-brand-50 p-8 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-white text-brand-700 shadow-card"><Mail size={26} /></span>
        <h2 className="text-xl font-bold text-ink-900">تحتاج مساعدة إضافية؟</h2>
        <p className="text-ink-600">راسل فريق الدعم وسنرد عليك في أقرب وقت.</p>
        <a href={`mailto:${supportEmail}`} className="font-bold text-brand-700 underline" dir="ltr">{supportEmail}</a>
      </div>
    </DocPage>
  );
}
