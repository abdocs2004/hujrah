import { Link } from 'react-router-dom';
import { CalendarRange, Clock3, MessageSquare, UserRound } from 'lucide-react';
import type { Rental } from '../../types';
import { Badge, Button } from '../ui';
import { StatusBadge } from '../common/StatusBadge';
import { dateAr, money, relativeTime } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { imageUrl } from '../../lib/imageUrl';
import { PropertyPlaceholder } from '../illustrations/Placeholder';
import { useAuth } from '../../context/AuthContext';

export const RentalCard = ({ rental, onAccept, onReject, busy }: { rental: Rental; onAccept?: () => void; onReject?: () => void; busy?: boolean }) => {
  const { user } = useAuth();
  const type = rentalTypeOf(rental.rental_type);
  const waiting = rental.status === 'pending' && rental.tenant_status === 'pending';
  const studentActs = user?.role === 'student' && waiting;
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-ink-200/70 bg-white shadow-card sm:flex-row">
      <Link to={`/rentals/${rental.id}`} className="aspect-[16/9] shrink-0 overflow-hidden bg-ink-100 sm:aspect-auto sm:w-48" aria-label={rental.property_title}>
        {rental.property_main_image ? <img src={imageUrl(rental.property_main_image)} alt="" loading="lazy" className="size-full object-cover" /> : <PropertyPlaceholder className="size-full object-cover" />}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Link to={`/rentals/${rental.id}`} className="text-lg font-bold text-ink-900 hover:text-brand-700">{rental.property_title}</Link>
            <p className="text-sm text-ink-500">{rental.property_city} · {type.title}</p>
          </div>
          <div className="flex gap-1.5">{rental.source === 'external' && <Badge tone="muted">خارج المنصة</Badge>}{rental.ext_id && <Badge tone="sand">تمديد معلّق</Badge>}<StatusBadge kind="rental" value={rental.status} /></div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-600">
          <span className="inline-flex items-center gap-1.5"><CalendarRange size={15} />{rental.start_date ? dateAr(rental.start_date) : '—'} ← {rental.end_date ? dateAr(rental.end_date) : 'مفتوح'}</span>
          {rental.rent_amount && <span className="font-bold text-brand-800">{money(rental.rent_amount)}</span>}
          {rental.other_party_name && <span className="inline-flex items-center gap-1.5"><UserRound size={15} />{rental.other_party_name}</span>}
        </div>
        {waiting && rental.expires_at && <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-sand-700"><Clock3 size={13} />تنتهي مهلة الرد {relativeTime(rental.expires_at)}</p>}
        <div className="mt-auto flex flex-wrap gap-2">
          {studentActs && (<><Button size="sm" variant="primary" loading={busy} onClick={onAccept}>قبول الإيجار</Button><Button size="sm" variant="dangerSoft" disabled={busy} onClick={onReject}>رفض</Button></>)}
          <Link to={`/rentals/${rental.id}`} className="inline-flex h-9 items-center rounded-lg border border-ink-200 bg-white px-3.5 text-sm font-semibold text-ink-800 hover:bg-ink-50">التفاصيل</Link>
          {rental.conversation_id && <Link to={`/messages/${rental.conversation_id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-50 px-3.5 text-sm font-semibold text-brand-800 hover:bg-brand-100"><MessageSquare size={15} />مراسلة</Link>}
        </div>
      </div>
    </div>
  );
};
