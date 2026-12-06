import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { logoutFirebase } from '../../backend/session';
import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { friendlyError, settingsRequest } from './data';
import { Card, Field } from './kit';

export function ChangePasswordCard({ className = '', adminLayout = false }: { className?: string; adminLayout?: boolean }) {
  const ar = useUILanguage().startsWith('ar');
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');

    if (!currentPassword) {
      setError(ar ? 'يرجى إدخال كلمة المرور الحالية.' : translateText('Please enter your current password.'));
      return;
    }
    if (newPassword.length < 8) {
      setError(ar ? 'استخدم 8 أحرف على الأقل لكلمة المرور الجديدة.' : translateText('Use at least 8 characters for the new password.'));
      return;
    }
    if (adminLayout && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}$/.test(newPassword)) { setError(translateText('Use uppercase and lowercase letters, a number and a special character.')); return; }
    if (newPassword !== confirmPassword) {
      setError(ar ? 'كلمتا المرور الجديدتان غير متطابقتين.' : translateText('The new passwords do not match.'));
      return;
    }
    if (currentPassword === newPassword) {
      setError(ar ? 'اختر كلمة مرور جديدة مختلفة عن كلمة المرور الحالية.' : translateText('Choose a new password different from your current password.'));
      return;
    }

    setBusy(true);
    try {
      await settingsRequest('/security/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await logoutFirebase();
      navigate('/auth/login', { replace: true, state: { passwordUpdated: true } });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title={adminLayout ? (ar ? 'تحديث كلمة المرور' : translateText('Update Password')) : (ar ? 'تغيير كلمة المرور' : translateText('Change Password'))}
      description={
        ar
          ? 'قم بتحديث كلمة مرور حسابك. سيتم تسجيل خروجك تلقائياً بعد التحديث لإعادة تسجيل الدخول بأمان.'
          : translateText('Update your account password. For your security, you will be automatically signed out after updating.')
      }
      className={className}
    >
      <form className="st-password-change-form" onSubmit={handleSubmit}>
        <div className="st-form-grid three">
          <Field label={(ar ? 'كلمة المرور الحالية' : translateText("Current Password")) + (adminLayout ? ' *' : '')}>
            <div className="st-password-input-wrap">
              <input
                required
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder={ar ? 'أدخل كلمة المرور الحالية' : translateText("Enter current password")}
                disabled={busy}
              />
              <button
                type="button"
                className="st-password-eye"
                onClick={() => setShowCurrent(v => !v)}
                aria-label={showCurrent ? translateText("Hide current password") : translateText("Show current password")}
                aria-pressed={showCurrent}
                disabled={busy}
                tabIndex={0}
              >
                {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </Field>

          <Field label={(ar ? 'كلمة المرور الجديدة' : translateText("New Password")) + (adminLayout ? ' *' : '')}>
            <div className="st-password-input-wrap">
              <input
                required
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder={ar ? '8 أحرف على الأقل' : translateText("At least 8 characters")}
                disabled={busy}
              />
              <button
                type="button"
                className="st-password-eye"
                onClick={() => setShowNew(v => !v)}
                aria-label={showNew ? translateText("Hide new password") : translateText("Show new password")}
                aria-pressed={showNew}
                disabled={busy}
                tabIndex={adminLayout ? 0 : -1}
              >
                {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </Field>

          <Field label={(ar ? 'تأكيد كلمة المرور الجديدة' : translateText("Confirm Password")) + (adminLayout ? ' *' : '')}>
            <div className="st-password-input-wrap">
              <input
                required
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder={ar ? 'أعد كتابة كلمة المرور الجديدة' : translateText("Re-enter new password")}
                disabled={busy}
              />
              <button
                type="button"
                className="st-password-eye"
                onClick={() => setShowConfirm(v => !v)}
                aria-label={showConfirm ? translateText("Hide confirm password") : translateText("Show confirm password")}
                aria-pressed={showConfirm}
                disabled={busy}
                tabIndex={adminLayout ? 0 : -1}
              >
                {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </Field>
        </div>

        {localizeNode(error && <p className="st-error" role="alert">{localizeNode(error)}</p>)}

        <div className="st-password-footer">
          <span className="st-note" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <ShieldCheck size={15} />
            {ar
              ? 'استخدم 8 أحرف على الأقل. سيتم إنهاء الجلسة الحالية وتحويلك لصفحة تسجيل الدخول فور الحفظ.'
              : translateText('Use at least 8 characters. Updating your password will sign you out and redirect to login.')}
          </span>
          <button type="button" className="st-secondary" hidden={!adminLayout} disabled={busy} onClick={() => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setShowCurrent(false); setShowNew(false); setShowConfirm(false); setError(''); }}>{translateText('Cancel')}</button>
          <button type="submit" className="st-primary" disabled={busy}>
            <KeyRound size={15} />
            {ar ? (busy ? 'جاري التحديث…' : 'تحديث كلمة المرور') : localizeNode(busy ? 'Updating…' : 'Update Password')}
          </button>
        </div>
      </form>
    </Card>
  );
}
