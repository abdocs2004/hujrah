import type { ReactNode } from 'react';

export const DocPage = ({ title, subtitle, updated, children }: { title: string; subtitle?: string; updated?: string; children: ReactNode }) => (
  <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
    <p className="text-sm font-bold text-sand-600">{updated ? `آخر تحديث: ${updated}` : 'حُجرة'}</p>
    <h1 className="mt-1 text-[38px] font-bold leading-tight text-ink-900">{title}</h1>
    {subtitle && <p className="mt-3 text-lg leading-8 text-ink-600">{subtitle}</p>}
    <div className="mt-10 space-y-9">{children}</div>
  </div>
);

export const DocSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-3 text-2xl font-bold text-ink-900">{title}</h2>
    <div className="space-y-3 text-[16px] leading-8 text-ink-700 [&_li]:ms-5 [&_li]:list-disc [&_ul]:space-y-1.5">{children}</div>
  </section>
);
