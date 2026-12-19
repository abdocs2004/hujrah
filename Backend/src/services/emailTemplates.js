const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

const linkFor = (path = '/') => {
  const safePath = typeof path === 'string' && path.startsWith('/') ? path : '/';
  return `${process.env.FRONTEND_URL || 'http://localhost:5173'}${safePath}`;
};

const layout = (title, message, path) => {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const url = escapeHtml(linkFor(path));
  return {
    subject: `${safeTitle} - حُجرة Hugrah`,
    html: `<!doctype html><html lang="ar" dir="rtl"><body style="font-family:Arial;background:#F2F6F6;padding:32px;color:#202033"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:32px"><h1 style="color:#0E4A5C">حُجرة Hugrah</h1><h2>${safeTitle}</h2><p>${safeMessage}</p><p><a href="${url}" style="display:inline-block;background:#0E4A5C;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">فتح حُجرة</a></p></div></body></html>`,
    text: `حُجرة Hugrah\n\n${title}\n${message}\n\n${linkFor(path)}`,
  };
};

const propertyMessage = (data, message) => {
  const propertyTitle = data?.propertyTitle ? ` "${data.propertyTitle}"` : '';
  return layout('تحديث بشأن العقار', `${message}${propertyTitle}.`, data?.link || '/owner/properties');
};

export const emailTemplates = {
  rental_proposed: (data) => layout('اقتراح سكن جديد', 'يوجد اقتراح سكن جديد يحتاج إلى مراجعتك.', data?.link || '/rentals'),
  rental_accepted: (data) => layout('تم قبول اقتراح السكن', 'تم قبول اقتراح السكن الخاص بك.', data?.link || '/rentals'),
  rental_rejected: (data) => layout('تم رفض اقتراح السكن', 'تم رفض اقتراح السكن الخاص بك.', data?.link || '/rentals'),
  rental_pending_reminder: (data) => layout('تذكير بطلب الإيجار', 'ما زال طلب الإيجار ينتظر ردك.', data?.link || '/rentals'),
  rental_expired: (data) => layout('انتهت صلاحية اقتراح السكن', 'انتهت صلاحية اقتراح السكن.', data?.link || '/rentals'),
  rental_ending_soon: (data) => layout('الإيجار يقترب من نهايته', 'ينتهي إيجار السكن خلال سبعة أيام.', data?.link || '/rentals'),
  rental_ended_review_open: (data) => layout('يمكنك إضافة تقييم', 'انتهى التفاعل ويمكنك الآن إضافة تقييم.', data?.link || '/rentals'),
  review_reminder: (data) => layout('تذكير بالتقييم', 'لديك تقييم يمكنك إكماله.', data?.link || '/rentals'),
  reviews_revealed: (data) => layout('ظهرت التقييمات', 'التقييمات المرتبطة بتجربتك أصبحت متاحة.', data?.link || '/rentals'),
  review_removed: (data) => layout('تم إخفاء تقييم', 'أخفت إدارة المنصة تقييمًا مرتبطًا بتجربة الإيجار.', data?.link || '/rentals'),
  rental_request_received: (data) => layout('طلب إيجار جديد', 'أرسل طالب طلبًا لاستئجار أحد عقاراتك.', data?.link || '/owner/requests'),
  rental_request_approved: (data) => layout('تمت الموافقة على طلبك', 'وافق المالك على طلب السكن الخاص بك. راجع تفاصيل الإيجار.', data?.link || '/rentals'),
  rental_request_declined: (data) => layout('تعذر قبول طلبك', 'اعتذر المالك عن طلب السكن الخاص بك. يمكنك البحث عن سكن آخر قريب من جامعتك.', data?.link || '/search'),
  rental_extension_proposed: (data) => layout('اقتراح تمديد إيجار', 'يوجد اقتراح لتمديد مدة الإيجار ينتظر ردك.', data?.link || '/rentals'),
  rental_extension_accepted: (data) => layout('تم قبول التمديد', 'تم قبول تمديد مدة الإيجار.', data?.link || '/rentals'),
  rental_ended_early: (data) => layout('تم إنهاء الإيجار', 'تم إنهاء الإيجار قبل موعده. يمكنك إضافة تقييمك لاحقًا.', data?.link || '/rentals'),
  property_needs_update: (data) => propertyMessage(data, 'يحتاج عقارك إلى تحديث'),
  property_approved: (data) => propertyMessage(data, 'تم اعتماد عقارك'),
  property_rejected: (data) => propertyMessage(data, 'تم رفض عقارك'),
  account_suspended: (data) => layout('تم تعليق الحساب', 'تم تعليق حسابك. راجع المنصة لمعرفة التفاصيل.', data?.link || '/support'),
};

export const renderEmailTemplate = (name, data = {}) => {
  const template = emailTemplates[name];
  if (!template) {
    throw new Error('EMAIL_TEMPLATE_NOT_FOUND');
  }
  return template(data);
};
