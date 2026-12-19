import { Badge } from '../ui';
import { PROPERTY_STATUS, RENTAL_STATUS, REQUEST_STATUS } from '../../lib/constants';

type Kind = 'property' | 'rental' | 'request';
export const StatusBadge = ({ kind, value }: { kind: Kind; value: string }) => {
  const table = kind === 'property' ? PROPERTY_STATUS : kind === 'rental' ? RENTAL_STATUS : REQUEST_STATUS;
  const entry = table[value] ?? { label: value, tone: 'muted' as const };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
};
