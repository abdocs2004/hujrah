import { useParams, Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { postsApi } from '../../services/endpoints';
import { useAsync } from '../../lib/useAsync';
import { PostCard } from '../../components/community/PostCard';
import { ErrorState, PageLoader } from '../../components/ui';

export default function PostDetails() {
  const { id } = useParams();
  const { data, loading, error, reload } = useAsync(() => postsApi.get(id as string), [id]);
  if (loading) return <PageLoader />;
  if (error || !data) return <ErrorState message={error ?? 'المنشور غير موجود أو لم يعد متاحًا'} onRetry={reload} />;
  return (
    <div className="mx-auto max-w-2xl">
      <Link to="/community" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700"><ArrowRight size={16} />العودة للمجتمع</Link>
      <PostCard post={data} detail onChanged={() => void reload(true)} />
    </div>
  );
}
