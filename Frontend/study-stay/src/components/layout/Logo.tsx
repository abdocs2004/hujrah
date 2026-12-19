import { Link } from 'react-router-dom';
import { cx } from '../../lib/cx';

export const LogoMark = ({ size = 36, className }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
    <rect width="64" height="64" rx="17" fill="#0E4F5C" />
    <path d="M18 50V30c0-8.3 6.7-15 14-15s14 6.7 14 15v20H18z" fill="#F5AD2F" />
    <path d="M26 50V33c0-3.7 2.7-6.5 6-6.5s6 2.8 6 6.5v17H26z" fill="#0E4F5C" />
    <circle cx="32" cy="10.5" r="3" fill="#F5AD2F" />
  </svg>
);

export const Logo = ({ to = '/', light, className }: { to?: string; light?: boolean; className?: string }) => (
  <Link to={to} className={cx('inline-flex items-center gap-2.5', className)} aria-label="حُجرة - الصفحة الرئيسية">
    <LogoMark />
    <span className={cx('font-display text-[26px] font-bold leading-none', light ? 'text-white' : 'text-brand-800')}>حُجرة</span>
  </Link>
);
