import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, BedDouble, Bath, Footprints, Heart, MapPin, Ruler, Users } from 'lucide-react';
import type { Property } from '../../types';
import { genderLabel, rentalTypeOf, featureLabel } from '../../lib/constants';
import { distanceLabel, money, num, travelLabel } from '../../lib/format';
import { imageUrl } from '../../lib/imageUrl';
import { cx } from '../../lib/cx';
import { Badge, Stars } from '../ui';
import { PropertyPlaceholder } from '../illustrations/Placeholder';
import { favoritesApi } from '../../services/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';

interface Props { property: Property; active?: boolean; onHover?: (id: number | null) => void; layout?: 'grid' | 'row'; onFavoriteChange?: (id: number, value: boolean) => void }

export const FavoriteButton = ({ id, initial, onChange, className }: { id: number; initial: boolean; onChange?: (value: boolean) => void; className?: string }) => {
  const { user } = useAuth();
  const toast = useToast();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  if (!user || user.role === 'owner') return null;
  const toggle = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const next = !value;
    setValue(next);
    setBusy(true);
    try {
      if (next) await favoritesApi.addProperty(id); else await favoritesApi.removeProperty(id);
      onChange?.(next);
      toast.success(next ? 'تمت الإضافة إلى المفضلة' : 'أُزيل من المفضلة');
    } catch (error) {
      setValue(!next);
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={toggle} aria-pressed={value} aria-label={value ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      className={cx('grid size-10 place-items-center rounded-full bg-white/95 shadow-md transition hover:scale-110', className)}>
      <Heart size={20} className={value ? 'fill-bad-600 text-bad-600' : 'text-ink-600'} />
    </button>
  );
};

export const PropertyCard = ({ property: p, active, onHover, layout = 'grid', onFavoriteChange }: Props) => {
  const type = rentalTypeOf(p.rental_type);
  const image = p.main_image || p.images?.[0];
  const walk = travelLabel(p.distance_km);
  const features = Array.isArray(p.features) ? p.features : [];
  const unitsLabel = p.rental_type === 'whole' ? null : `${num(p.available_units)} ${p.rental_type === 'per_bed' ? 'سرير' : 'غرفة'} متاحة`;
  return (
    <Link to={`/properties/${p.id}`} onMouseEnter={() => onHover?.(p.id)} onMouseLeave={() => onHover?.(null)}
      className={cx('group overflow-hidden rounded-2xl border bg-white shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift', layout === 'row' ? 'flex flex-col sm:flex-row' : 'flex flex-col', active ? 'border-sand-400 ring-2 ring-sand-300' : 'border-ink-200/70')}>
      <div className={cx('relative shrink-0 overflow-hidden bg-ink-100', layout === 'row' ? 'aspect-[16/10] sm:aspect-auto sm:w-64' : 'aspect-[16/11]')}>
        {image ? <img src={imageUrl(image)} alt={p.title} loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" /> : <PropertyPlaceholder className="size-full object-cover" />}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="brand">{type.title}</Badge>
            {p.gender_policy !== 'any' && <Badge tone="sand">{genderLabel(p.gender_policy)}</Badge>}
          </div>
          <FavoriteButton id={p.id} initial={Boolean(p.is_favorite)} onChange={(value) => onFavoriteChange?.(p.id, value)} />
        </div>
        {p.distance_km !== null && (
          <span className="absolute bottom-3 start-3 inline-flex items-center gap-1.5 rounded-full bg-ink-950/80 px-3 py-1 text-xs font-semibold text-white backdrop-blur"><Footprints size={13} />{distanceLabel(p.distance_km)}{p.distance_university ? ` من ${p.distance_university}` : ''}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="line-clamp-2 text-[17px] font-bold leading-snug text-ink-900">{p.title}</h3>
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-500"><MapPin size={14} className="shrink-0" /><span className="line-clamp-1">{p.city} · {p.address}</span></p>
        {walk && <p className="mt-1 text-xs font-medium text-brand-700">{walk}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ink-600">
          <span className="inline-flex items-center gap-1.5"><BedDouble size={15} />{num(p.rooms)} غرف</span>
          <span className="inline-flex items-center gap-1.5"><Bath size={15} />{num(p.bathrooms)} حمام</span>
          {Number(p.size) > 0 && <span className="inline-flex items-center gap-1.5"><Ruler size={15} />{num(p.size)} م²</span>}
          {unitsLabel && <span className="inline-flex items-center gap-1.5 font-semibold text-ok-700"><Users size={15} />{unitsLabel}</span>}
        </div>
        {features.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">{features.slice(0, 3).map((feature) => <span key={feature} className="rounded-md bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-600">{featureLabel(feature)}</span>)}{features.length > 3 && <span className="px-1 text-xs text-ink-400">+{num(features.length - 3)}</span>}</div>
        )}
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div>
            <p className="text-[22px] font-bold leading-none text-brand-800">{money(p.rent)}</p>
            <p className="mt-1 text-xs text-ink-500">{type.per}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {p.owner_verified && <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700"><BadgeCheck size={14} />مالك موثّق</span>}
            {Number(p.review_count) > 0 && <Stars value={Number(p.average_rating)} size={13} showValue count={Number(p.review_count)} />}
          </div>
        </div>
      </div>
    </Link>
  );
};

export const PropertyCardSkeleton = () => (
  <div className="overflow-hidden rounded-2xl border border-ink-200/70 bg-white">
    <div className="skeleton aspect-[16/11] rounded-none" />
    <div className="space-y-3 p-4"><div className="skeleton h-5 w-4/5" /><div className="skeleton h-4 w-3/5" /><div className="skeleton h-4 w-2/3" /><div className="skeleton mt-6 h-7 w-1/3" /></div>
  </div>
);
