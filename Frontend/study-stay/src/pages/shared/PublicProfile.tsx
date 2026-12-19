import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { BadgeCheck, Flag, GraduationCap } from 'lucide-react';
import { authApi, reviewsApi } from '../../services/endpoints';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../../context/AuthContext';
import { Avatar, Button, Card, ErrorState, PageLoader, Stars } from '../../components/ui';
import { ReportDialog } from '../../components/common/ReportDialog';
import { dateAr, relativeTime } from '../../lib/format';
import type { ReviewsSummary } from '../../types';

export default function PublicProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [report, setReport] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    const profile = await authApi.publicUser(Number(id));
    const reviews: ReviewsSummary | null = await reviewsApi.forUser(Number(id)).catch(() => null);
    return { profile, reviews };
  }, [id]);
  if (loading) return <PageLoader />;
  if (error || !data) return <ErrorState message={error ?? 'المستخدم غير موجود'} onRetry={reload} />;
  const { profile, reviews } = data;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Card className="p-6 text-center">
        <Avatar name={profile.name} src={profile.profile_image} size={92} className="mx-auto" />
        <h1 className="mt-4 flex items-center justify-center gap-2 text-2xl font-bold text-ink-900">{profile.name}{profile.verified && <BadgeCheck className="text-brand-600" size={22} />}</h1>
        <p className="mt-1 text-ink-500">{profile.role === 'owner' ? 'مالك عقارات' : 'طالب'}{profile.created_at && ` · عضو منذ ${dateAr(profile.created_at)}`}</p>
        {profile.university && <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700"><GraduationCap size={16} />{profile.university}</p>}
        {profile.bio && <p className="mx-auto mt-4 max-w-md leading-8 text-ink-700">{profile.bio}</p>}
        {user && user.id !== profile.id && user.role !== 'admin' && <Button variant="ghost" size="sm" className="mt-4" onClick={() => setReport(true)}><Flag size={15} />إبلاغ</Button>}
      </Card>
      <Card className="p-6">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold text-ink-900">التقييمات</h2>{reviews && reviews.totalReviews > 0 && <Stars value={reviews.averageRating} showValue count={reviews.totalReviews} />}</div>
        {!reviews || reviews.reviews.length === 0 ? <p className="text-ink-500">لا توجد تقييمات بعد.</p> : (
          <ul className="space-y-3">{reviews.reviews.map((review) => (<li key={review.id} className="rounded-2xl bg-ink-50 p-4"><div className="flex items-center justify-between"><span className="font-semibold text-ink-900">{review.reviewer_name}</span><Stars value={review.rating} size={14} /></div>{review.comment && <p className="mt-2 leading-8 text-ink-700">{review.comment}</p>}<p className="mt-1 text-xs text-ink-400">{relativeTime(review.created_at)}</p></li>))}</ul>
        )}
      </Card>
      <ReportDialog open={report} onClose={() => setReport(false)} target={{ type: 'user', id: profile.id }} title="إبلاغ عن المستخدم" />
    </div>
  );
}
