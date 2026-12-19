import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { propertiesApi, rentalsApi } from '../../services/endpoints';
import type { Property, Rental } from '../../types';
import { RentalCard } from '../../components/rentals/RentalCard';
import { NewRentalDialog } from '../../components/rentals/NewRentalDialog';
import { Button, EmptyState, ErrorState, LinkButton, PageHeader, Segmented, Skeleton } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { useSearchParams } from 'react-router-dom';

type Tab = 'waiting' | 'active' | 'past';

export default function Rentals() {
  const { user } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const [rentals, setRentals] = useState<Rental[] | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('active');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [newOpen, setNewOpen] = useState(params.has('propertyId'));
  const isOwner = user?.role === 'owner';

  const load = useCallback(async () => {
    try { setRentals(await rentalsApi.mine()); setError(null); } catch (err) { setError(errorMessage(err)); setRentals([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (isOwner) propertiesApi.mine().then(setProperties).catch(() => setProperties([])); }, [isOwner]);

  const buckets = useMemo(() => {
    const list = rentals ?? [];
    return {
      waiting: list.filter((r) => r.status === 'pending'),
      active: list.filter((r) => r.status === 'active'),
      past: list.filter((r) => !['pending', 'active'].includes(r.status)),
    };
  }, [rentals]);
  useEffect(() => { if (rentals && buckets.active.length === 0 && buckets.waiting.length > 0) setTab('waiting'); }, [rentals, buckets.active.length, buckets.waiting.length]);

  const respond = async (rental: Rental, accept: boolean) => {
    setBusyId(rental.id);
    try { await rentalsApi.respond(rental.id, accept); toast.success(accept ? 'تم قبول الإيجار' : 'تم رفض الاقتراح'); await load(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusyId(null); }
  };

  const shown = buckets[tab];
  return (
    <div>
      <PageHeader title={isOwner ? 'إيجارات عقاراتي' : 'إيجاراتي'} subtitle={isOwner ? 'تابع الإيجارات الجارية والمقترحة والمنتهية لكل عقار.' : 'اقتراحات الملاك، والإيجارات الحالية، وسجلّك السابق.'}
        actions={isOwner ? <Button variant="accent" onClick={() => setNewOpen(true)}><Plus size={18} />تسجيل إيجار</Button> : undefined} />
      <Segmented value={tab} onChange={setTab} className="mb-6" options={[{ value: 'active', label: 'الحالية', count: 0 }, { value: 'waiting', label: isOwner ? 'بانتظار الطالب' : 'بانتظار ردّي', count: isOwner ? 0 : buckets.waiting.length }, { value: 'past', label: 'السابقة' }]} />
      {rentals === null ? <div className="space-y-4">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-40" />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
        : shown.length === 0 ? (
          <EmptyState icon={<KeyRound size={30} />} title={tab === 'active' ? 'لا توجد إيجارات سارية' : tab === 'waiting' ? 'لا توجد اقتراحات معلّقة' : 'لا يوجد سجل سابق'}
            text={isOwner ? 'عندما يوافق طالب على اقتراحك أو تقبل طلبه سيظهر الإيجار هنا.' : 'عندما يقبل مالك طلبك أو يرسل لك اقتراحًا سيظهر الإيجار هنا.'}
            action={!isOwner ? <LinkButton to="/search">ابحث عن سكن</LinkButton> : undefined} />
        ) : <div className="space-y-4">{shown.map((rental) => <RentalCard key={`${rental.id}-${rental.student_id ?? 'x'}`} rental={rental} busy={busyId === rental.id} onAccept={() => respond(rental, true)} onReject={() => respond(rental, false)} />)}</div>}
      {isOwner && <NewRentalDialog open={newOpen} onClose={() => setNewOpen(false)} onDone={load} properties={properties} initialPropertyId={params.get('propertyId') ? Number(params.get('propertyId')) : null} />}
    </div>
  );
}
