import { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { GraduationCap, Building2 } from 'lucide-react';
import { authApi } from '../../services/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { Button, Modal } from '../ui';
import { cx } from '../../lib/cx';
import type { User } from '../../types';

export const GOOGLE_ENABLED = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

interface Props { roleHint?: 'student' | 'owner'; onDone: (user: User) => void }

export const GoogleAuthButton = ({ roleHint, onDone }: Props) => {
  const { signIn } = useAuth();
  const toast = useToast();
  const [credential, setCredential] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [role, setRole] = useState<'student' | 'owner'>(roleHint ?? 'student');
  const [busy, setBusy] = useState(false);

  const complete = async (idToken: string, chosenRole?: 'student' | 'owner') => {
    setBusy(true);
    try {
      const result = await authApi.google(idToken, chosenRole ? { role: chosenRole } : roleHint ? { role: roleHint } : undefined);
      if (result.needs_registration) {
        setCredential(idToken);
        setPicking(true);
        return;
      }
      if (result.token && result.user) {
        await signIn(result.token, result.user);
        setPicking(false);
        onDone(result.user);
      }
    } catch (error) {
      toast.error(errorMessage(error, 'تعذر الدخول بحساب Google'));
    } finally {
      setBusy(false);
    }
  };

  if (!GOOGLE_ENABLED) return null;
  return (
    <>
      <div className="flex justify-center [&>div]:w-full" aria-busy={busy}>
        <GoogleLogin onSuccess={(response) => { if (response.credential) void complete(response.credential); }} onError={() => toast.error('تعذر الدخول بحساب Google')} text="continue_with" shape="pill" size="large" width="400" />
      </div>
      <Modal open={picking} onClose={() => setPicking(false)} title="كيف ستستخدم حُجرة؟" size="sm"
        footer={<Button full loading={busy} onClick={() => credential && complete(credential, role)}>متابعة</Button>}>
        <p className="mb-4 text-sm text-ink-500">هذه أول مرة تدخل فيها بهذا الحساب. اختر نوع حسابك لنجهّزه لك.</p>
        <div className="grid grid-cols-2 gap-3">
          {([['student', 'طالب', 'أبحث عن سكن', GraduationCap], ['owner', 'مالك', 'أعرض عقارًا', Building2]] as const).map(([value, title, hint, Icon]) => (
            <button key={value} type="button" onClick={() => setRole(value)} aria-pressed={role === value}
              className={cx('flex flex-col items-center gap-1.5 rounded-2xl border-2 p-4 transition', role === value ? 'border-brand-600 bg-brand-50' : 'border-ink-200 hover:border-ink-300')}>
              <Icon size={28} className={role === value ? 'text-brand-700' : 'text-ink-400'} />
              <span className="font-bold text-ink-900">{title}</span><span className="text-xs text-ink-500">{hint}</span>
            </button>
          ))}
        </div>
      </Modal>
    </>
  );
};
