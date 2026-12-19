export const cx = (...parts: Array<string | number | false | null | undefined>) => parts.filter(Boolean).join(' ');
