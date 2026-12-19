import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { favoritesApi } from '../../services/endpoints';
import type { Property } from '../../types';
import { PropertyCard, PropertyCardSkeleton } from '../../components/property/PropertyCard';
import { EmptyState, ErrorState, LinkButton, PageHeader } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

export default function Favorites() {
  const [items, setItems] = useState<Property[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => favoritesApi.properties().then(setItems).catch((err) => { setError(errorMessage(err)); setItems([]); });
  useEffect(() => { void load(); }, []);
  return (
    <div>
      <PageHeader title="المفضلة" subtitle="العقارات التي حفظتها لتقارن بينها وتعود إليها." />
      {items === null ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((n) => <PropertyCardSkeleton key={n} />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
        : items.length === 0 ? <EmptyState icon={<Heart size={30} />} title="لم تحفظ أي عقار بعد" text="اضغط على القلب في أي إعلان ليظهر هنا." action={<LinkButton to="/search">ابحث عن سكن</LinkButton>} />
        : (<div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{items.map((property) => (
          <div key={property.id} className={cx('relative', !(property as Property & { is_available?: boolean }).is_available && 'opacity-80')}>
            <PropertyCard property={property} onFavoriteChange={(id, value) => { if (!value) setItems((current) => current?.filter((item) => item.id !== id) ?? null); }} />
            {!(property as Property & { is_available?: boolean }).is_available && <span className="absolute start-3 top-14 rounded-full bg-ink-900 px-3 py-1 text-xs font-bold text-white">غير متاح حاليًا</span>}
          </div>))}</div>)}
    </div>
  );
}
