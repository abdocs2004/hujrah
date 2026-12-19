import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { notificationsApi } from '../../services/endpoints';
import type { AppNotification } from '../../types';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { getSocket } from '../../services/socket';
import { errorMessage } from '../../lib/errors';
import { relativeTime } from '../../lib/format';
import { cx } from '../../lib/cx';

export default function Notifications() {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => { try { setItems(await notificationsApi.list()); setError(null); } catch (err) { setError(errorMessage(err)); setItems([]); } };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const refresh = () => { void load(); };
    socket.on('new_notification', refresh);
    return () => { socket.off('new_notification', refresh); };
  }, []);

  const open = async (item: AppNotification) => {
    if (!item.is_read) { setItems((current) => current?.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n)) ?? null); notificationsApi.read(item.id).catch(() => undefined); }
    if (item.link) navigate(item.link);
  };
  const readAll = async () => { try { await notificationsApi.readAll(); setItems((current) => current?.map((n) => ({ ...n, is_read: 1 })) ?? null); toast.success('تم تعليم الكل كمقروء'); } catch (err) { toast.error(errorMessage(err)); } };
  const remove = async (id: number) => { setItems((current) => current?.filter((n) => n.id !== id) ?? null); notificationsApi.remove(id).catch(() => undefined); };
  const unread = items?.filter((item) => !item.is_read).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="الإشعارات" subtitle={unread ? `لديك ${unread.toLocaleString('ar-EG')} إشعار غير مقروء` : 'أنت على اطلاع بكل جديد'} actions={unread > 0 ? <Button variant="secondary" size="sm" onClick={readAll}><CheckCheck size={16} />تعليم الكل كمقروء</Button> : undefined} />
      {items === null ? <div className="space-y-3">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-20" />)}</div>
        : error ? <ErrorState message={error} onRetry={load} />
        : items.length === 0 ? <EmptyState icon={<Bell size={30} />} title="لا توجد إشعارات" text="ستظهر هنا ردود الملاك وطلبات الإيجار والتنبيهات المهمة." />
        : (
          <ul className="space-y-2.5">
            {items.map((item) => (
              <li key={item.id} className={cx('group flex items-start gap-3 rounded-2xl border p-4 transition', item.is_read ? 'border-ink-200/70 bg-white' : 'border-brand-200 bg-brand-50')}>
                <button type="button" onClick={() => open(item)} className="flex min-w-0 flex-1 items-start gap-3 text-start">
                  <span className={cx('mt-2 size-2.5 shrink-0 rounded-full', item.is_read ? 'bg-ink-200' : 'bg-sand-500')} />
                  <span className="min-w-0"><span className="block font-bold text-ink-900">{item.title}</span><span className="mt-0.5 block text-[15px] leading-7 text-ink-600">{item.body}</span><span className="mt-1 block text-xs text-ink-400">{relativeTime(item.created_at)}</span></span>
                </button>
                <button type="button" onClick={() => remove(item.id)} aria-label="حذف الإشعار" className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-400 opacity-0 transition hover:bg-white hover:text-bad-600 focus:opacity-100 group-hover:opacity-100"><Trash2 size={17} /></button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
