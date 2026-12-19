const nf = new Intl.NumberFormat('ar-EG');

export const num = (value: number | string | null | undefined) => nf.format(Number(value ?? 0));

export const money = (value: number | string | null | undefined) => `${nf.format(Math.round(Number(value ?? 0)))} ج.م`;

export const dateAr = (value: string | Date | null | undefined, withYear = true) => {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) });
};

export const timeAr = (value: string | Date | null | undefined) => {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
};

export const relativeTime = (value: string | Date | null | undefined) => {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return 'الآن';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `منذ ${num(minutes)} دقيقة`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `منذ ${num(hours)} ساعة`;
  const days = Math.round(hours / 24);
  if (days < 7) return `منذ ${num(days)} يوم`;
  return dateAr(date);
};

export const toDateInput = (value: string | Date | null | undefined) => {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

export const addDays = (days: number, from = new Date()) => {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

export const distanceLabel = (km: number | null | undefined) => {
  if (km === null || km === undefined) return null;
  if (km < 1) return `${num(Math.round(km * 1000))} م`;
  return `${num(Math.round(km * 10) / 10)} كم`;
};

// وقت المشي التقريبي (٥ كم/س) أو الركوب لمسافات أطول
export const travelLabel = (km: number | null | undefined) => {
  if (km === null || km === undefined) return null;
  if (km <= 1.5) return `${num(Math.max(1, Math.round((km / 5) * 60)))} دقيقة مشيًا`;
  return `${num(Math.max(3, Math.round((km / 25) * 60)))} دقيقة بالمواصلات`;
};
