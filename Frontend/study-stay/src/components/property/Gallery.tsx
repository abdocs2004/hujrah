import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { imageUrl } from '../../lib/imageUrl';
import { cx } from '../../lib/cx';
import { PropertyPlaceholder } from '../illustrations/Placeholder';
import { num } from '../../lib/format';

export const Gallery = ({ images, title }: { images: string[]; title: string }) => {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const count = images.length;
  const go = useCallback((delta: number) => setIndex((current) => (current + delta + count) % count), [count]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key === 'ArrowLeft') go(1);
      if (event.key === 'ArrowRight') go(-1);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, go]);

  if (count === 0) return <div className="aspect-[16/9] overflow-hidden rounded-3xl"><PropertyPlaceholder className="size-full object-cover" /></div>;

  return (
    <div>
      <div className="grid gap-2.5 lg:grid-cols-[1fr_180px]">
        <button type="button" onClick={() => setOpen(true)} className="group relative aspect-[16/10] overflow-hidden rounded-3xl bg-ink-100 lg:aspect-auto lg:h-[460px]" aria-label="تكبير الصورة">
          <img src={imageUrl(images[index])} alt={`${title} - صورة ${num(index + 1)}`} className="size-full object-cover transition duration-500 group-hover:scale-[1.02]" />
          <span className="absolute bottom-3 start-3 inline-flex items-center gap-1.5 rounded-full bg-ink-950/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur"><Expand size={14} />{num(index + 1)} / {num(count)}</span>
          {count > 1 && (<>
            <span onClick={(event) => { event.stopPropagation(); go(1); }} role="button" aria-label="التالية" className="absolute start-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 opacity-0 shadow transition group-hover:opacity-100"><ChevronLeft size={20} /></span>
            <span onClick={(event) => { event.stopPropagation(); go(-1); }} role="button" aria-label="السابقة" className="absolute end-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 opacity-0 shadow transition group-hover:opacity-100"><ChevronRight size={20} /></span>
          </>)}
        </button>
        {count > 1 && (
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto lg:max-h-[460px] lg:flex-col lg:overflow-y-auto">
            {images.map((src, position) => (
              <button key={src + position} type="button" onClick={() => setIndex(position)} aria-label={`الصورة ${num(position + 1)}`} aria-current={position === index}
                className={cx('aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-xl border-2 transition lg:w-full', position === index ? 'border-brand-600' : 'border-transparent opacity-70 hover:opacity-100')}>
                <img src={imageUrl(src)} alt="" loading="lazy" className="size-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
      {open && createPortal(
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-ink-950/95" role="dialog" aria-modal="true" aria-label="معرض الصور">
          <button type="button" onClick={() => setOpen(false)} className="absolute end-4 top-4 grid size-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="إغلاق"><X size={22} /></button>
          {count > 1 && <button type="button" onClick={() => go(1)} className="absolute start-4 grid size-12 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="التالية"><ChevronLeft size={26} /></button>}
          <img src={imageUrl(images[index])} alt={title} className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain" />
          {count > 1 && <button type="button" onClick={() => go(-1)} className="absolute end-20 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 sm:end-4" aria-label="السابقة"><ChevronRight size={26} /></button>}
          <p className="absolute bottom-5 rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">{num(index + 1)} / {num(count)}</p>
        </div>, document.body)}
    </div>
  );
};
