import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BedDouble, Bookmark, DoorOpen, Flag, MapPin, MessageSquare, Pencil, Phone, Search, Trash2, Users, Wallet } from 'lucide-react';
import type { Post } from '../../types';
import { Avatar, Badge, Button, Card, ConfirmDialog } from '../ui';
import { ReportDialog } from '../common/ReportDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { chatApi, favoritesApi, postsApi } from '../../services/endpoints';
import { genderLabel } from '../../lib/constants';
import { money, num, relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';

interface Props { post: Post; onChanged?: () => void; onEdit?: (post: Post) => void; detail?: boolean }

export const PostCard = ({ post, onChanged, onEdit, detail }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(Boolean(post.is_favorite));
  const [report, setReport] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const mine = user?.id === post.student_id;
  const isHave = post.post_type === 'have_room';

  const contact = async () => {
    if (!user) { navigate(`/login?next=${encodeURIComponent('/community')}`); return; }
    setBusy(true);
    try { const conv = await chatApi.start({ user1_id: user.id, user2_id: post.student_id, post_id: post.id }); navigate(`/messages/${conv.id}`); } catch (error) { toast.error(errorMessage(error)); } finally { setBusy(false); }
  };
  const toggleSave = async () => {
    const next = !saved; setSaved(next);
    try { if (next) await favoritesApi.addPost(post.id); else await favoritesApi.removePost(post.id); toast.success(next ? 'تم حفظ المنشور' : 'أُزيل من المحفوظات'); } catch (error) { setSaved(!next); toast.error(errorMessage(error)); }
  };
  const toggleStatus = async () => {
    setBusy(true);
    try { await postsApi.update(post.id, { status: post.status === 'active' ? 'closed' : 'active' }); toast.success(post.status === 'active' ? 'تم إغلاق المنشور' : 'تمت إعادة فتح المنشور'); onChanged?.(); } catch (error) { toast.error(errorMessage(error)); } finally { setBusy(false); }
  };
  const remove = async () => { try { await postsApi.remove(post.id); toast.success('تم حذف المنشور'); setConfirmDelete(false); onChanged?.(); } catch (error) { toast.error(errorMessage(error)); } };

  return (
    <Card className="flex flex-col p-5 transition hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar name={post.student_name} src={post.student_image} size={46} />
          <div><p className="font-bold text-ink-900">{post.student_name}</p><p className="text-[13px] text-ink-500">{post.university ?? 'جامعة غير محددة'} · {relativeTime(post.created_at)}</p></div>
        </div>
        <Badge tone={isHave ? 'ok' : 'info'}>{isHave ? <DoorOpen size={13} /> : <Search size={13} />}{isHave ? 'عنده سكن' : 'يبحث عن سكن'}</Badge>
      </div>
      <p className={`mt-4 whitespace-pre-line leading-8 text-ink-800 ${detail ? '' : 'line-clamp-4'}`}>{post.description}</p>
      <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-semibold text-ink-700">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-ink-100 px-2.5 py-1"><Wallet size={14} />{money(post.budget)} {isHave ? 'للفرد' : 'ميزانية الفرد'}</span>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-ink-100 px-2.5 py-1"><MapPin size={14} />{post.city}{post.preferred_area ? ` · ${post.preferred_area}` : ''}</span>
        {isHave ? <span className="inline-flex items-center gap-1.5 rounded-lg bg-ok-50 px-2.5 py-1 text-ok-700"><Users size={14} />{num(post.spots_available ?? 1)} أماكن متاحة</span>
          : <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1 text-brand-800"><Users size={14} />{Number(post.group_size) > 1 ? `مجموعة من ${num(post.group_size)}` : 'فرد واحد'}</span>}
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-ink-100 px-2.5 py-1"><BedDouble size={14} />{num(post.rooms)} غرف</span>
        {post.gender_preference !== 'any' && <span className="rounded-lg bg-sand-100 px-2.5 py-1 text-sand-700">{genderLabel(post.gender_preference)}</span>}
      </div>
      {post.student_phone && <a href={`tel:${post.student_phone}`} dir="ltr" className="mt-3 inline-flex items-center gap-2 self-start text-sm font-semibold text-brand-700"><Phone size={15} />{post.student_phone}</a>}
      {post.status !== 'active' && <div className="mt-3"><Badge tone={post.status === 'hidden' ? 'bad' : 'muted'}>{post.status === 'hidden' ? 'مخفي من الإدارة' : 'مغلق'}</Badge></div>}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
        {mine ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => onEdit?.(post)}><Pencil size={15} />تعديل</Button>
            {post.status !== 'hidden' && <Button size="sm" variant="secondary" loading={busy} onClick={toggleStatus}>{post.status === 'active' ? 'إغلاق' : 'إعادة فتح'}</Button>}
            <Button size="sm" variant="dangerSoft" onClick={() => setConfirmDelete(true)}><Trash2 size={15} />حذف</Button>
          </>
        ) : (
          <>
            <Button size="sm" loading={busy} onClick={contact}><MessageSquare size={15} />{user?.role === 'owner' ? 'راسل الطالب' : 'راسل'}</Button>
            {user?.role === 'owner' && <Button size="sm" variant="secondary" onClick={toggleSave} aria-pressed={saved}><Bookmark size={15} className={saved ? 'fill-brand-700 text-brand-700' : ''} />{saved ? 'محفوظ' : 'حفظ'}</Button>}
            {!detail && <Link to={`/community/${post.id}`} className="text-sm font-semibold text-brand-700 hover:underline">التفاصيل</Link>}
            {user && <button type="button" onClick={() => setReport(true)} className="ms-auto inline-flex items-center gap-1 text-xs font-medium text-ink-400 hover:text-bad-600"><Flag size={13} />إبلاغ</button>}
          </>
        )}
      </div>
      <ReportDialog open={report} onClose={() => setReport(false)} target={{ type: 'post', id: post.id }} title="إبلاغ عن المنشور" />
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={remove} title="حذف المنشور" danger confirmLabel="حذف" message="سيُحذف المنشور نهائيًا ولن يظهر للآخرين." />
    </Card>
  );
};
