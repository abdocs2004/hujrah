import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Ban, BadgeCheck, Building2, Check, CheckCheck, Flag, MessageSquareText, MoreVertical, SendHorizontal, Users } from 'lucide-react';
import { chatApi } from '../../services/endpoints';
import type { Conversation, Message } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getSocket, waitForSocket } from '../../services/socket';
import { Alert, Avatar, Button, ConfirmDialog, EmptyState, Skeleton, Spinner } from '../../components/ui';
import { ReportDialog } from '../../components/common/ReportDialog';
import { dateAr, relativeTime, timeAr } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

const roleLabel = (role: string) => (role === 'owner' ? 'مالك' : role === 'student' ? 'طالب' : 'إدارة');

export default function Messages() {
  const { id } = useParams();
  const activeId = id ? Number(id) : null;
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    try { setConversations(await chatApi.conversations()); setLoadError(null); } catch (error) { setLoadError(errorMessage(error)); setConversations((current) => current ?? []); }
  }, []);
  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const refresh = () => { void loadConversations(); };
    socket.on('new_message_notification', refresh);
    socket.on('new_message', refresh);
    return () => { socket.off('new_message_notification', refresh); socket.off('new_message', refresh); };
  }, [loadConversations, user]);

  return (
    <div className="-mx-4 -mt-6 sm:-mx-6 lg:mx-0 lg:mt-0">
      <div className="grid h-[calc(100dvh-8.2rem)] overflow-hidden bg-white lg:h-[calc(100vh-7.5rem)] lg:grid-cols-[340px_1fr] lg:rounded-3xl lg:border lg:border-ink-200/70 lg:shadow-card">
        <aside className={cx('flex min-h-0 flex-col border-ink-100 lg:border-e', activeId && 'hidden lg:flex')}>
          <div className="border-b border-ink-100 p-4"><h1 className="text-xl font-bold text-ink-900">الرسائل</h1></div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {conversations === null ? <div className="space-y-3 p-4">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-16" />)}</div>
              : loadError && conversations.length === 0 ? <div className="p-4"><Alert tone="bad">{loadError}</Alert></div>
              : conversations.length === 0 ? <div className="p-5"><EmptyState icon={<MessageSquareText size={28} />} title="لا توجد محادثات بعد" text="ابدأ من صفحة عقار أو منشور في المجتمع بزر «راسل»." /></div>
              : <ul>{conversations.map((conversation) => (
                <li key={conversation.id}>
                  <Link to={`/messages/${conversation.id}`} className={cx('flex items-center gap-3 border-b border-ink-50 px-4 py-3.5 transition hover:bg-ink-50', conversation.id === activeId && 'bg-brand-50')}>
                    <Avatar name={conversation.other_user_name} src={conversation.other_user_image} size={46} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2"><p className="truncate font-bold text-ink-900">{conversation.other_user_name}</p><span className="shrink-0 text-[11px] text-ink-400">{conversation.last_message_time ? relativeTime(conversation.last_message_time) : ''}</span></div>
                      <p className="truncate text-xs text-brand-700">{conversation.property_title ?? (conversation.post_id ? 'منشور في المجتمع' : roleLabel(conversation.other_user_role))}</p>
                      <div className="flex items-center justify-between gap-2"><p className="truncate text-sm text-ink-500">{conversation.last_message ?? 'لا توجد رسائل'}</p>{Number(conversation.unread_count) > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-sand-400 px-1.5 text-[11px] font-bold leading-5 text-ink-950">{Number(conversation.unread_count).toLocaleString('ar-EG')}</span>}</div>
                    </div>
                  </Link>
                </li>))}</ul>}
          </div>
        </aside>
        <section className={cx('min-h-0 min-w-0', !activeId && 'hidden lg:block')}>
          {activeId ? <Thread key={activeId} conversationId={activeId} onChanged={loadConversations} /> : (
            <div className="grid h-full place-items-center p-8 text-center"><div><span className="mx-auto mb-4 grid size-20 place-items-center rounded-3xl bg-brand-50 text-brand-600"><MessageSquareText size={38} /></span><h2 className="text-xl font-bold text-ink-900">اختر محادثة</h2><p className="mt-1 text-ink-500">اختر محادثة من القائمة لعرض الرسائل.</p></div></div>
          )}
        </section>
      </div>
    </div>
  );
}

const Thread = ({ conversationId, onChanged }: { conversationId: number; onChanged: () => void }) => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const lastTypingEmit = useRef(0);

  const scrollEnd = (smooth = true) => window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' }), 30);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([chatApi.conversation(conversationId), chatApi.messages(conversationId)])
      .then(([conv, page]) => { if (!active) return; setConversation(conv); setMessages(page.messages); setNextBefore(page.next_before_id); setLoading(false); scrollEnd(false); void chatApi.markRead(conversationId).then(onChanged).catch(() => undefined); })
      .catch((err) => { if (active) { setError(errorMessage(err, 'تعذر فتح المحادثة')); setLoading(false); } });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    if (!conversation) return undefined;
    let cancelled = false;
    const socket = getSocket();
    waitForSocket().then((connected) => { if (!cancelled) connected.emit('join_conversation', { conversation_id: conversationId }, () => undefined); }).catch(() => undefined);
    const onMessage = (message: Message) => {
      if (message.conversation_id !== conversationId) return;
      setMessages((current) => (current.some((item) => item.id === message.id) ? current : [...current, message]));
      getSocket()?.emit('mark_read', { conversation_id: conversationId });
      scrollEnd();
      onChanged();
    };
    const onTyping = (payload: { conversation_id: number; user_id: number }) => { if (payload.conversation_id === conversationId && payload.user_id !== user?.id) { setTyping(true); scrollEnd(); } };
    const onStop = (payload: { conversation_id: number; user_id: number }) => { if (payload.conversation_id === conversationId && payload.user_id !== user?.id) setTyping(false); };
    const onRead = (payload: { conversation_id: number; reader_id: number }) => { if (payload.conversation_id === conversationId) setMessages((current) => current.map((item) => (item.sender_id === user?.id ? { ...item, is_read: 1 } : item))); };
    socket?.on('new_message', onMessage); socket?.on('typing', onTyping); socket?.on('stop_typing', onStop); socket?.on('message_read', onRead);
    return () => { cancelled = true; socket?.off('new_message', onMessage); socket?.off('typing', onTyping); socket?.off('stop_typing', onStop); socket?.off('message_read', onRead); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation?.id, conversationId, user?.id]);

  const loadOlder = async () => {
    if (!nextBefore) return;
    const previousHeight = listRef.current?.scrollHeight ?? 0;
    try {
      const page = await chatApi.messages(conversationId, nextBefore);
      setMessages((current) => [...page.messages, ...current]);
      setNextBefore(page.next_before_id);
      window.setTimeout(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight - previousHeight; }, 20);
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const onType = (value: string) => {
    setText(value);
    const socket = getSocket();
    if (!socket?.connected) return;
    if (Date.now() - lastTypingEmit.current > 2000) { socket.emit('typing', { conversation_id: conversationId }); lastTypingEmit.current = Date.now(); }
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => { socket.emit('stop_typing', { conversation_id: conversationId }); lastTypingEmit.current = 0; }, 1800);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending || !conversation) return;
    setSending(true);
    const clientId = crypto.randomUUID();
    const socket = getSocket();
    try {
      let created: Message | null = null;
      if (socket?.connected) {
        created = await new Promise<Message>((resolve, reject) => {
          socket.timeout(6000).emit('send_message', { conversation_id: conversationId, message: body, client_id: clientId }, (timeoutError: Error | null, ack?: { success: boolean; data?: Message; error?: { message: string } }) => {
            if (timeoutError) reject(new Error('انتهت مهلة الإرسال، تحقق من اتصالك'));
            else if (ack?.success && ack.data) resolve(ack.data);
            else reject(new Error(ack?.error?.message || 'تعذر إرسال الرسالة'));
          });
        });
      } else {
        created = await chatApi.send({ conversation_id: conversationId, message: body, client_id: clientId });
      }
      setText('');
      setMessages((current) => (current.some((item) => item.id === created!.id) ? current : [...current, created!]));
      scrollEnd();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const toggleBlock = async () => {
    if (!conversation?.other_user) return;
    try {
      if (conversation.blocked_by_me) { await chatApi.unblock(conversation.other_user.id); toast.success('تم إلغاء الحظر'); } else { await chatApi.block(conversation.other_user.id); toast.success('تم حظر المستخدم'); }
      setBlockOpen(false);
      setConversation(await chatApi.conversation(conversationId));
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const groups = useMemo(() => {
    const result: Array<{ day: string; items: Message[] }> = [];
    messages.forEach((message) => {
      const day = dateAr(message.created_at);
      const last = result[result.length - 1];
      if (last && last.day === day) last.items.push(message); else result.push({ day, items: [message] });
    });
    return result;
  }, [messages]);

  if (loading) return <div className="grid h-full place-items-center"><Spinner className="size-8" /></div>;
  if (error || !conversation) return <div className="grid h-full place-items-center p-6"><Alert tone="bad">{error ?? 'المحادثة غير موجودة'}</Alert></div>;

  const other = conversation.other_user;
  const blocked = Boolean(conversation.blocked_by_me || conversation.blocked_me || other?.deleted);
  const otherName = other?.deleted ? 'مستخدم محذوف' : conversation.other_user_name;

  return (
    <div className="flex h-full flex-col bg-ink-50/60">
      <header className="flex items-center gap-3 border-b border-ink-100 bg-white px-3 py-3 sm:px-4">
        <button type="button" onClick={() => navigate('/messages')} className="grid size-10 place-items-center rounded-xl text-ink-600 hover:bg-ink-100 lg:hidden" aria-label="رجوع"><ArrowRight size={21} /></button>
        <Avatar name={otherName} src={conversation.other_user_image} size={44} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-bold text-ink-900">{otherName}{other?.verified && <BadgeCheck size={16} className="text-brand-600" />}<span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">{roleLabel(conversation.other_user_role)}</span></p>
          {conversation.property_id ? <Link to={`/properties/${conversation.property_id}`} className="flex items-center gap-1 truncate text-xs font-semibold text-brand-700"><Building2 size={12} />{conversation.property_title ?? 'عرض العقار'}</Link>
            : conversation.post_id ? <Link to={`/community/${conversation.post_id}`} className="flex items-center gap-1 text-xs font-semibold text-brand-700"><Users size={12} />عرض المنشور</Link> : null}
        </div>
        <div className="relative">
          <button type="button" onClick={() => setMenu((value) => !value)} className="grid size-10 place-items-center rounded-xl text-ink-600 hover:bg-ink-100" aria-label="خيارات" aria-expanded={menu}><MoreVertical size={20} /></button>
          {menu && (<><div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
            <div className="anim-pop absolute end-0 top-11 z-20 w-52 overflow-hidden rounded-2xl border border-ink-200 bg-white py-1.5 shadow-lift">
              <button type="button" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50" onClick={() => { setMenu(false); setBlockOpen(true); }}><Ban size={16} />{conversation.blocked_by_me ? 'إلغاء الحظر' : 'حظر المستخدم'}</button>
              <button type="button" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-bad-700 hover:bg-bad-50" onClick={() => { setMenu(false); setReportOpen(true); }}><Flag size={16} />إبلاغ عن المستخدم</button>
            </div></>)}
        </div>
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6" aria-live="polite">
        {nextBefore && <div className="mb-4 text-center"><Button variant="secondary" size="sm" onClick={loadOlder}>تحميل رسائل أقدم</Button></div>}
        {messages.length === 0 && <p className="mt-10 text-center text-sm text-ink-500">ابدأ المحادثة بتحية. لا تشارك بيانات حساسة أو أموالًا قبل المعاينة.</p>}
        {groups.map((group) => (
          <div key={group.day}>
            <p className="my-4 text-center text-xs font-semibold text-ink-400"><span className="rounded-full bg-white px-3 py-1 shadow-sm">{group.day}</span></p>
            {group.items.map((message) => {
              const mine = message.sender_id === user?.id;
              return (
                <div key={message.id} className={cx('mb-1.5 flex', mine ? 'justify-start' : 'justify-end')}>
                  <div className={cx('max-w-[80%] rounded-2xl px-4 py-2.5 text-[15px] leading-7 shadow-sm sm:max-w-[65%]', mine ? 'rounded-ss-md bg-brand-700 text-white' : 'rounded-se-md bg-white text-ink-900')}>
                    <p className="whitespace-pre-wrap break-words">{message.message}</p>
                    <p className={cx('mt-0.5 flex items-center justify-end gap-1 text-[10px]', mine ? 'text-brand-200' : 'text-ink-400')}>{timeAr(message.created_at)}{mine && (message.is_read ? <CheckCheck size={13} className="text-sand-300" /> : <Check size={13} />)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {typing && <p className="mt-2 text-xs font-semibold text-ink-400">{otherName} يكتب الآن…</p>}
        <div ref={endRef} />
      </div>

      <footer className="border-t border-ink-100 bg-white p-3 safe-bottom sm:p-4">
        {blocked ? <Alert tone="warn">{other?.deleted ? 'هذا الحساب محذوف ولا يمكن مراسلته.' : conversation.blocked_by_me ? 'أنت حاظر هذا المستخدم. ألغِ الحظر لإرسال رسائل.' : 'لا يمكنك مراسلة هذا المستخدم.'}</Alert> : (
          <div className="flex items-end gap-2.5">
            <textarea value={text} onChange={(event) => onType(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} rows={1} maxLength={2000} placeholder="اكتب رسالتك…" aria-label="الرسالة"
              className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-ink-200 bg-ink-50 px-4 py-2.5 text-[15px] focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/15" />
            <Button size="md" onClick={send} loading={sending} disabled={!text.trim()} aria-label="إرسال" className="size-11 !px-0"><SendHorizontal size={20} className="rotate-180" /></Button>
          </div>
        )}
      </footer>

      <ConfirmDialog open={blockOpen} onClose={() => setBlockOpen(false)} onConfirm={toggleBlock} danger={!conversation.blocked_by_me} title={conversation.blocked_by_me ? 'إلغاء الحظر' : 'حظر المستخدم'}
        confirmLabel={conversation.blocked_by_me ? 'إلغاء الحظر' : 'حظر'} message={conversation.blocked_by_me ? 'سيتمكن من مراسلتك مرة أخرى.' : 'لن يتمكن من مراسلتك، ولن تتمكن من مراسلته حتى تلغي الحظر.'} />
      {other && <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} target={{ type: 'user', id: other.id }} title="إبلاغ عن المستخدم" />}
    </div>
  );
};
