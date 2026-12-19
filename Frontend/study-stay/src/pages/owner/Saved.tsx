import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { favoritesApi } from '../../services/endpoints';
import type { Post } from '../../types';
import { PostCard } from '../../components/community/PostCard';
import { EmptyState, ErrorState, LinkButton, PageHeader, Skeleton } from '../../components/ui';
import { errorMessage } from '../../lib/errors';

export default function OwnerSaved() {
  const [items, setItems] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => favoritesApi.posts().then((rows) => setItems(rows.map((post) => ({ ...post, is_favorite: true })))).catch((err) => { setError(errorMessage(err)); setItems([]); });
  useEffect(() => { void load(); }, []);
  return (
    <div>
      <PageHeader title="منشورات محفوظة" subtitle="طلبات الطلاب والمجموعات التي حفظتها لتعود إليها وتراسلهم." />
      {items === null ? <div className="grid gap-5 md:grid-cols-2">{[1, 2].map((n) => <Skeleton key={n} className="h-56" />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
        : items.length === 0 ? <EmptyState icon={<Bookmark size={30} />} title="لا توجد منشورات محفوظة" text="اضغط «حفظ» في أي منشور بالمجتمع ليظهر هنا." action={<LinkButton to="/community">تصفح المجتمع</LinkButton>} />
        : <div className="grid gap-5 md:grid-cols-2">{items.map((post) => <PostCard key={post.id} post={post} onChanged={load} />)}</div>}
    </div>
  );
}
