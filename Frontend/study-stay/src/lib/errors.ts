import axios from 'axios';

export const errorMessage = (error: unknown, fallback = 'حدث خطأ غير متوقع، حاول مرة أخرى') => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; details?: Array<{ message?: string }> } | undefined;
    if (data?.message) return data.message;
    if (!error.response) return 'تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى';
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};

export const fieldErrors = (error: unknown): Record<string, string> => {
  if (!axios.isAxiosError(error)) return {};
  const data = error.response?.data as { field?: string; message?: string; details?: Array<{ path?: string; field?: string; message?: string }> } | undefined;
  const result: Record<string, string> = {};
  if (data?.field && data.message) result[data.field] = data.message;
  data?.details?.forEach((detail) => {
    const key = detail.path || detail.field;
    if (key && detail.message) result[String(key).replace(/^body\./, '')] = detail.message;
  });
  return result;
};

export const errorCode = (error: unknown) =>
  axios.isAxiosError(error) ? (error.response?.data as { code?: string } | undefined)?.code : undefined;
