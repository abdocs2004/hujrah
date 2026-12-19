import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import { postsApi } from '../../services/endpoints';
import type { Meta, Post } from '../../types';
import { PostCard } from '../../components/community/PostCard';
import { PostFormModal } from '../../components/community/PostFormModal';
import { Alert, Button, EmptyState, ErrorState, Input, PageHeader, Pagination, Segmented, Select, Skeleton } from '../../components/ui';
import { useUniversities } from '../../context/UniversitiesContext';
import { useAuth } from '../../context/AuthContext';
import { useDebounced } from '../../lib/useAsync';
import { errorMessage } from '../../lib/errors';

type Kind = '' | 'need_room' | 'have_room';

export default function Community() {
  const { user } = useAuth();
  const universities = useUniversities();
  const [kind, setKind] = useState<Kind>('');
  const [university, setUniversity] = useState('');
  const [gender, setGender] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [text, setText] = useState('');
  const q = useDebounced(text, 400);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Post[]>([]);
  const [meta, setMeta] = useState<Meta | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Post | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => { setPage(1); }, [kind, university, gender, maxBudget, q]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(null);
    postsApi.list({ post_type: kind, university_id: university, gender, budget_max: maxBudget, q, page, limit: 12 })
      .then((result) => { if (active) { setItems(result.items); setMeta(result.meta); } })
      .catch((err) => { if (active) setError(errorMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, university, gender, maxBudget, q, page, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  const isStudent = user?.role === 'student';

  return (
    <div>
      <PageHeader eyebrow="مجتمع حُجرة" title="ابحث عن زملاء سكن، أو عن طلاب يناسبون عقارك"
        subtitle={isStudent ? 'انشر طلبك لتصلك العروض، أو تصفح منشورات غيرك وتواصل معهم.' : 'تصفح طلبات الطلاب والمجموعات، وراسل من يناسب عقارك المتاح.'}
        actions={isStudent ? <Button variant="accent" onClick={() => { setEditing(null); setFormOpen(true); }}><Plus size={18} />انشر طلبك</Button> : undefined} />

      {user?.role === 'owner' && <div className="mb-5"><Alert tone="info" title="لأصحاب العقارات">يمكنك مراسلة أي طالب أو مجموعة تبحث عن سكن، وحفظ المنشورات المهمة لتعود إليها.</Alert></div>}

      <div className="mb-6 space-y-3">
        <Segmented value={kind} onChange={setKind} options={[{ value: '', label: 'الكل' }, { value: 'need_room', label: 'يبحثون عن سكن' }, { value: 'have_room', label: 'لديهم سكن ويريدون زملاء' }]} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input aria-label="بحث" startIcon={<Search size={17} />} placeholder="ابحث في المنشورات…" value={text} onChange={(event) => setText(event.target.value)} />
          <Select aria-label="الجامعة" value={university} onChange={(event) => setUniversity(event.target.value)}><option value="">كل الجامعات</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
          <Select aria-label="النوع" value={gender} onChange={(event) => setGender(event.target.value)}><option value="">ذكور وإناث</option><option value="male">ذكور فقط</option><option value="female">إناث فقط</option></Select>
          <Input aria-label="أقصى ميزانية" type="number" inputMode="numeric" min={0} placeholder="أقصى ميزانية للفرد" value={maxBudget} onChange={(event) => setMaxBudget(event.target.value)} />
        </div>
      </div>

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-56" />)}</div>
      ) : error ? <ErrorState message={error} onRetry={reload} />
        : items.length === 0 ? <EmptyState icon={<Users size={30} />} title="لا توجد منشورات مطابقة" text="كن أول من ينشر! الطلاب والملاك يتصفحون المجتمع باستمرار." action={isStudent ? <Button onClick={() => setFormOpen(true)}><Plus size={17} />انشر طلبك</Button> : undefined} />
        : (<>
          <div className="grid gap-5 md:grid-cols-2">{items.map((post) => <PostCard key={post.id} post={post} onChanged={reload} onEdit={(value) => { setEditing(value); setFormOpen(true); }} />)}</div>
          <Pagination page={meta?.page ?? page} totalPages={meta?.totalPages ?? 1} onChange={(next) => { setPage(next); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
        </>)}

      {isStudent && <PostFormModal open={formOpen} post={editing} onClose={() => setFormOpen(false)} onSaved={reload} />}
    </div>
  );
}
