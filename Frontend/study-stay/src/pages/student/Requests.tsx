import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Plus, ScrollText } from 'lucide-react';
import { postsApi, rentalsApi } from '../../services/endpoints';
import type { Post, RentalRequest } from '../../types';
import { PostCard } from '../../components/community/PostCard';
import { PostFormModal } from '../../components/community/PostFormModal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button, Card, EmptyState, LinkButton, PageHeader, Segmented, Skeleton } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { dateAr, money, relativeTime } from '../../lib/format';
import { rentalTypeOf } from '../../lib/constants';
import { imageUrl } from '../../lib/imageUrl';
import { PropertyPlaceholder } from '../../components/illustrations/Placeholder';

export default function Requests() {
  const toast = useToast();
  const [tab, setTab] = useState<'requests' | 'posts'>('requests');
  const [requests, setRequests] = useState<RentalRequest[] | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Post | null>(null);

  const load = useCallback(() => {
    rentalsApi.myRequests().then(setRequests).catch(() => setRequests([]));
    postsApi.mine().then(setPosts).catch(() => setPosts([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const cancel = async (id: number) => { try { await rentalsApi.cancelRequest(id); toast.success('تم إلغاء الطلب'); load(); } catch (err) { toast.error(errorMessage(err)); } };

  return (
    <div>
      <PageHeader title="طلباتي ومنشوراتي" subtitle="تابع طلبات الإيجار التي أرسلتها ومنشوراتك في المجتمع."
        actions={tab === 'posts' ? <Button variant="accent" onClick={() => { setEditing(null); setFormOpen(true); }}><Plus size={18} />منشور جديد</Button> : undefined} />
      <Segmented className="mb-6" value={tab} onChange={setTab} options={[{ value: 'requests', label: 'طلبات الإيجار', count: requests?.filter((r) => r.status === 'pending').length ?? 0 }, { value: 'posts', label: 'منشوراتي' }]} />

      {tab === 'requests' && (requests === null ? <Skeleton className="h-40" /> : requests.length === 0
        ? <EmptyState icon={<ClipboardList size={30} />} title="لم ترسل طلبات إيجار بعد" text="افتح أي عقار واضغط «اطلب هذا السكن» ليصل طلبك للمالك." action={<LinkButton to="/search">ابحث عن سكن</LinkButton>} />
        : <ul className="space-y-4">{requests.map((request) => (
          <li key={request.id}><Card className="flex flex-col gap-4 p-4 sm:flex-row">
            <Link to={`/properties/${request.property_id}`} className="aspect-[16/10] shrink-0 overflow-hidden rounded-xl bg-ink-100 sm:aspect-auto sm:w-40">{request.property_image ? <img src={imageUrl(request.property_image)} alt="" className="size-full object-cover" loading="lazy" /> : <PropertyPlaceholder className="size-full object-cover" />}</Link>
            <div className="flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2"><Link to={`/properties/${request.property_id}`} className="text-lg font-bold text-ink-900 hover:text-brand-700">{request.property_title}</Link><StatusBadge kind="request" value={request.status} /></div>
              <p className="mt-1 text-sm text-ink-500">{request.owner_name} · {money(request.rent)} {rentalTypeOf(request.rental_type).unit}</p>
              <p className="mt-2 text-sm text-ink-600">من {dateAr(request.start_date)} إلى {dateAr(request.end_date)} · أُرسل {relativeTime(request.created_at)}</p>
              {request.decline_reason && <p className="mt-2 rounded-lg bg-bad-50 p-3 text-sm text-bad-700">سبب الرفض: {request.decline_reason}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {request.status === 'pending' && <Button size="sm" variant="secondary" onClick={() => cancel(request.id)}>إلغاء الطلب</Button>}
                {request.status === 'approved' && request.rental_id && <LinkButton size="sm" to={`/rentals/${request.rental_id}`}>فتح الإيجار</LinkButton>}
              </div>
            </div>
          </Card></li>))}</ul>)}

      {tab === 'posts' && (posts === null ? <Skeleton className="h-40" /> : posts.length === 0
        ? <EmptyState icon={<ScrollText size={30} />} title="لم تنشر في المجتمع بعد" text="انشر أنك تبحث عن سكن مع مجموعتك، أو أن لديك أماكن في شقتك." action={<Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus size={17} />انشر الآن</Button>} />
        : <div className="grid gap-5 md:grid-cols-2">{posts.map((post) => <PostCard key={post.id} post={post} onChanged={load} onEdit={(value) => { setEditing(value); setFormOpen(true); }} />)}</div>)}
      <PostFormModal open={formOpen} post={editing} onClose={() => setFormOpen(false)} onSaved={load} />
    </div>
  );
}
