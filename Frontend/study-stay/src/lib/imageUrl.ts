const origin = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').replace(/\/api\/v1\/?$/, '');
export const imageUrl = (value?: string | null) => {
  if (!value) return '';
  if (/^(https?:|data:|blob:)/.test(value)) return value;
  return `${origin}${value.startsWith('/') ? '' : '/'}${value}`;
};
