export const MAX_DISTANCE_KM = 15;
export const MIN_IMAGES = 3;
export const MAX_IMAGES = 8;

export type RentalType = 'whole' | 'per_room' | 'per_bed';

export const RENTAL_TYPES: Array<{ value: RentalType; title: string; unit: string; hint: string; per: string }> = [
  { value: 'whole', title: 'الشقة كاملة', unit: 'للشقة', per: 'شهريًا للشقة', hint: 'تؤجرها لطالب واحد أو مجموعة متفقة، وتريح دماغك من إدارة العدد.' },
  { value: 'per_room', title: 'بالغرفة', unit: 'للغرفة', per: 'شهريًا للغرفة', hint: 'كل غرفة تُؤجَّر لطالب أو أكثر باتفاق مستقل.' },
  { value: 'per_bed', title: 'بالسرير', unit: 'للسرير', per: 'شهريًا للسرير', hint: 'أنسب لسكن المجموعات: مثلًا ٨ طلاب لكل طالب سرير.' },
];
export const rentalTypeOf = (value?: string | null) => RENTAL_TYPES.find((item) => item.value === value) ?? RENTAL_TYPES[0];

export const GENDER_POLICIES = [
  { value: 'any', label: 'للجميع' },
  { value: 'male', label: 'طلاب ذكور فقط' },
  { value: 'female', label: 'طالبات فقط' },
] as const;

export const genderLabel = (value?: string | null) => GENDER_POLICIES.find((item) => item.value === value)?.label ?? 'للجميع';

export const FEATURES: Array<{ key: string; label: string }> = [
  { key: 'wifi', label: 'واي فاي' },
  { key: 'ac', label: 'تكييف' },
  { key: 'furnished', label: 'مفروشة' },
  { key: 'kitchen', label: 'مطبخ' },
  { key: 'elevator', label: 'أسانسير' },
  { key: 'laundry', label: 'غسالة' },
  { key: 'security', label: 'أمن وحراسة' },
  { key: 'tv', label: 'تلفزيون' },
  { key: 'balcony', label: 'بلكونة' },
  { key: 'parking', label: 'موقف سيارات' },
  { key: 'private_bathroom', label: 'حمام خاص' },
  { key: 'shared_bathroom', label: 'حمام مشترك' },
  { key: 'gas', label: 'غاز طبيعي' },
  { key: 'water', label: 'مياه' },
  { key: 'electricity', label: 'كهرباء' },
  { key: 'garden', label: 'حديقة' },
];
export const featureLabel = (key: string) => FEATURES.find((item) => item.key === key)?.label ?? key;

export const PROPERTY_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted' }> = {
  pending: { label: 'قيد المراجعة', tone: 'warn' },
  approved: { label: 'معتمد', tone: 'ok' },
  rejected: { label: 'مرفوض', tone: 'bad' },
  paused: { label: 'متوقف مؤقتًا', tone: 'muted' },
  rented: { label: 'مؤجر بالكامل', tone: 'info' },
  needs_update: { label: 'يحتاج تحديثًا', tone: 'warn' },
  available: { label: 'متاح', tone: 'ok' },
};

export const RENTAL_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted' }> = {
  pending: { label: 'بانتظار الرد', tone: 'warn' },
  active: { label: 'ساري', tone: 'ok' },
  ended: { label: 'منتهٍ', tone: 'muted' },
  cancelled: { label: 'ملغي', tone: 'muted' },
  rejected: { label: 'مرفوض', tone: 'bad' },
  expired: { label: 'منتهي الصلاحية', tone: 'muted' },
};

export const REQUEST_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'muted' }> = {
  pending: { label: 'بانتظار المالك', tone: 'warn' },
  approved: { label: 'تمت الموافقة', tone: 'ok' },
  declined: { label: 'مرفوض', tone: 'bad' },
  cancelled: { label: 'ملغي', tone: 'muted' },
  expired: { label: 'انتهت المهلة', tone: 'muted' },
};

export const REPORT_REASONS = [
  { value: 'spam', label: 'محتوى مزعج أو إعلان' },
  { value: 'fake', label: 'معلومات مضللة أو مزيفة' },
  { value: 'scam', label: 'اشتباه احتيال' },
  { value: 'inappropriate', label: 'محتوى غير لائق' },
  { value: 'other', label: 'سبب آخر' },
] as const;
