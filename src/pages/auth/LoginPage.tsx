import { useUILanguage, translateText, localizeNode, formatDisplayMessage } from '../../i18n/display';
import { localeDirection, readPersistedLocale } from '../../i18n/initialLocale';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, BadgeCheck, CalendarDays, Check, Eye, EyeOff, Globe, LayoutDashboard, LoaderCircle, LockKeyhole, Mail, Moon, Shield, Sparkles, Sun, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { consumeAuthNotice, login, logoutFirebase, SessionError, sessionErrorMessage, type SessionErrorCode } from '../../backend/session';
import { resolveCustomerPrimaryPortalPath } from '../../backend/customerPortal';
import { backendError, callBackend } from '../../backend/firebase';
import type { StoredAuth } from '../../types/auth';
import { loginSuccess } from '../../store/slices/authSlice';
import { customerPasswordChangePath, routeForRole } from '../../router/ProtectedRoute';
import { canOpenPlatformPage, isPlatformTeamRole } from '../../router/platformAccess';
import { toggleTheme, setLanguage, type Language } from '../../store/slices/uiSlice';
import type { RootState } from '../../store';
import { showToast } from '../../utils/toast';
import { resetPendingWrites } from '../../backend/writeStatus';
import i18n from '../../i18n/i18n';
import { startDemoSession } from '../../demo/mode';
import './login-page.css';
import { LegalLinks } from '../legal/LegalLinks';


export const LoginPage: React.FC = () => {
  useUILanguage();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const searchParams = React.useMemo(() => new URLSearchParams(location.search), [location.search]);
  const prefilledEmail = searchParams.get('email')?.trim() || '';
  const isPortalInvite = searchParams.get('portal') === '1' || searchParams.get('portal') === 'true';
  const requestedReturnTo = searchParams.get('redirect') || '';
  const auth = useSelector((state: RootState) => state.auth);
  const currentLang = useSelector((state: RootState) => state.ui.language);
  const currentTheme = useSelector((state: RootState) => state.ui.theme);
  const [email, setEmail] = React.useState(prefilledEmail);
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pendingMfaSession, setPendingMfaSession] = React.useState<StoredAuth | null>(null);
  const [mfaCode, setMfaCode] = React.useState('');

  React.useEffect(() => {
    if (prefilledEmail && !email) setEmail(prefilledEmail);
  }, [prefilledEmail]);

  // Set English (EN) as default initial language if not explicitly chosen or persisted by user
  React.useEffect(() => {
    if (auth.isAuthenticated) return;
    const userSelected = localStorage.getItem('user_selected_lang');
    const persisted = readPersistedLocale();
    if (!userSelected && !persisted && (i18n.language !== 'en' || currentLang !== 'en')) {
      void i18n.changeLanguage('en');
      dispatch(setLanguage('en'));
      document.documentElement.dir = 'ltr';
      document.documentElement.lang = 'en';
      if (document.body) document.body.dir = 'ltr';
    }
  }, [dispatch]);

  const displayError = React.useMemo(() => {
    if (!errorCode) return '';
    switch (errorCode) {
      case 'empty-email':
        return currentLang === 'ar' ? 'يرجى إدخال البريد الإلكتروني للعمل.' : translateText('Please enter your work email.');
      case 'empty-password':
        return currentLang === 'ar' ? 'يرجى إدخال كلمة المرور.' : translateText('Please enter your password.');
      case 'short-password':
        return currentLang === 'ar' ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' : translateText('Password must be at least 6 characters long.');
      case 'invalid-credentials':
        return currentLang === 'ar' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : translateText('The email or password is incorrect.');
      case 'too-many-requests':
        return currentLang === 'ar' ? 'محاولات كثيرة خاطئة. يرجى المحاولة مرة أخرى لاحقًا.' : translateText('Too many attempts. Please try again later.');
      case 'network-failed':
        return currentLang === 'ar' ? 'انقطع الاتصال. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.' : translateText('Connection lost. Check your network and try again.');
      default:
        if (errorCode.startsWith('session:')) return sessionErrorMessage(errorCode.slice(8) as SessionErrorCode);
        return translateText(errorCode);
    }
  }, [errorCode, currentLang]);

  const handleLanguageChange = (newLang: Language) => {
    try {
      localStorage.setItem('user_selected_lang', newLang);
      localStorage.setItem('i18nextLng', newLang);
    } catch { /* Keep selection in Redux */ }
    void i18n.changeLanguage(newLang);
    dispatch(setLanguage(newLang));
    const dir = localeDirection(newLang);
    document.documentElement.dir = dir;
    document.documentElement.lang = newLang;
    if (document.body) document.body.dir = dir;
  };

  const handleThemeToggle = () => {
    dispatch(toggleTheme());
  };

  const handleEmailInvalid = (e: React.InvalidEvent<HTMLInputElement>) => {
    if (e.currentTarget.validity.valueMissing) {
      e.currentTarget.setCustomValidity(currentLang === 'ar' ? 'يرجى ملء هذا الحقل بالبريد الإلكتروني.' : translateText('Please enter your work email.'));
    } else if (e.currentTarget.validity.typeMismatch) {
      e.currentTarget.setCustomValidity(currentLang === 'ar' ? 'يرجى إدخال عنوان بريد إلكتروني صالح.' : translateText('Please enter a valid email address.'));
    } else {
      e.currentTarget.setCustomValidity('');
    }
  };

  const handlePasswordInvalid = (e: React.InvalidEvent<HTMLInputElement>) => {
    if (e.currentTarget.validity.valueMissing) {
      e.currentTarget.setCustomValidity(currentLang === 'ar' ? 'يرجى إدخال كلمة المرور.' : translateText('Please enter your password.'));
    } else if (e.currentTarget.validity.tooShort) {
      e.currentTarget.setCustomValidity(currentLang === 'ar' ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' : translateText('Password must be at least 6 characters long.'));
    } else {
      e.currentTarget.setCustomValidity('');
    }
  };

  const normalizedPrefill = prefilledEmail.trim().toLowerCase();
  const activeEmail = (auth.user?.email || '').trim().toLowerCase();
  const hasSessionConflict = auth.isAuthenticated && Boolean(
    auth.impersonation ||
    (normalizedPrefill && activeEmail && normalizedPrefill !== activeEmail)
  );

  React.useEffect(() => {
    if (busy || pendingMfaSession) return;
    if (hasSessionConflict) {
      void logoutFirebase();
      return;
    }
    if (auth.isAuthenticated && auth.role) {
      let cancelled = false;
      const stateFrom = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
      const hintPath = requestedReturnTo || stateFrom || '';
      if (auth.role === 'CUSTOMER' || isPortalInvite) {
        void resolveCustomerPrimaryPortalPath(auth.user?.id || '', auth.user?.email || '', hintPath).then(portalTarget => {
          if (cancelled) return;
          if (auth.user?.requiresPasswordChange || auth.user?.mustChangePassword) {
            navigate(customerPasswordChangePath(portalTarget), { replace: true });
            return;
          }
          navigate(portalTarget, { replace: true });
        });
        return () => { cancelled = true; };
      }
      if (auth.user?.requiresPasswordChange || auth.user?.mustChangePassword) {
        navigate(customerPasswordChangePath(hintPath || '/portal'), { replace: true });
        return;
      }
      navigate(routeForRole(auth.role, auth.user?.allowedTabs), { replace: true });
    }
  }, [
    busy,
    pendingMfaSession,
    hasSessionConflict,
    auth.isAuthenticated,
    auth.role,
    auth.user?.id,
    auth.user?.email,
    auth.user?.allowedTabs,
    auth.user?.requiresPasswordChange,
    auth.user?.mustChangePassword,
    isPortalInvite,
    requestedReturnTo,
    location.state,
    navigate,
  ]);

  // Explain why the user landed here after a forced sign-out (pending, deactivated, access denied…).
  React.useEffect(() => {
    const notice = consumeAuthNotice();
    if (!notice) return;
    setErrorCode(`session:${notice}`);
    showToast.error(sessionErrorMessage(notice));
  }, []);

  const finishSignIn = React.useCallback(async (session: StoredAuth) => {
    resetPendingWrites();
    showToast.dismissSaving();
    showToast.success(formatDisplayMessage('Welcome back, {{0}}!', session.user.name));
    dispatch(loginSuccess(session));
    const requestedPath =
      (requestedReturnTo.startsWith('/portal') ? requestedReturnTo : undefined) ||
      (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    if (session.role === 'CUSTOMER' || isPortalInvite) {
      const portalTarget = await resolveCustomerPrimaryPortalPath(session.user.id, session.user.email, requestedPath);
      navigate(
        session.user.requiresPasswordChange || session.user.mustChangePassword
          ? customerPasswordChangePath(portalTarget)
          : portalTarget,
        { replace: true },
      );
      return;
    }
    const canOpenRequestedPath = isPlatformTeamRole(session.role)
      ? requestedPath && (canOpenPlatformPage(session.role, requestedPath, session.user.allowedTabs) || requestedPath.startsWith('/portal'))
      : session.role === 'ADMIN'
        ? requestedPath?.startsWith('/admin') || requestedPath?.startsWith('/portal')
        : requestedPath?.startsWith('/dashboard') || requestedPath?.startsWith('/portal');
    const fallbackRoute = isPortalInvite && !requestedPath
      ? '/portal'
      : routeForRole(session.role, session.user.allowedTabs);
    navigate(session.user.requiresPasswordChange || session.user.mustChangePassword ? customerPasswordChangePath(requestedPath || '/portal') : canOpenRequestedPath ? requestedPath! : fallbackRoute, { replace: true });
  }, [dispatch, isPortalInvite, location.state, navigate, requestedReturnTo]);

  const submitMfa = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pendingMfaSession || busy) return;
    if (!mfaCode.trim()) {
      setErrorCode(currentLang === 'ar' ? 'أدخل رمز التحقق المكوّن من 6 أرقام أو رمز الاسترداد.' : 'Enter your 6-digit authenticator code or backup code.');
      return;
    }
    setBusy(true);
    setErrorCode(null);
    try {
      const res = await callBackend<{ verified?: boolean; usedBackupCode?: boolean }>('mfaService', {
        operation: 'verifyChallenge',
        code: mfaCode.trim(),
      });
      if (res?.usedBackupCode) {
        showToast.info(currentLang === 'ar' ? 'تم استخدام رمز الاسترداد بنجاح.' : translateText('Backup code accepted and consumed.'));
      }
      const verifiedSession = pendingMfaSession;
      setPendingMfaSession(null);
      setMfaCode('');
      await finishSignIn(verifiedSession);
    } catch (error) {
      setBusy(false);
      const msg = backendError(error);
      setErrorCode(msg);
      showToast.error(translateText(msg));
    }
  };

  const cancelMfa = async () => {
    setPendingMfaSession(null);
    setMfaCode('');
    setErrorCode(null);
    setBusy(false);
    await logoutFirebase().catch(() => {});
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setErrorCode(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorCode('empty-email');
      showToast.error(currentLang === 'ar' ? 'يرجى إدخال البريد الإلكتروني للعمل.' : translateText('Please enter your work email.'));
      return;
    }
    if (!password) {
      setErrorCode('empty-password');
      showToast.error(currentLang === 'ar' ? 'يرجى إدخال كلمة المرور.' : translateText('Please enter your password.'));
      return;
    }
    if (password.length < 6) {
      setErrorCode('short-password');
      showToast.error(currentLang === 'ar' ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' : translateText('Password must be at least 6 characters long.'));
      return;
    }

    setBusy(true);
    (async () => {
      let session;
      try {
        session = await login(trimmedEmail, password);
      } catch (error) {
        setBusy(false);
        if (error instanceof SessionError) {
          setErrorCode(`session:${error.code}`);
          showToast.error(sessionErrorMessage(error.code));
          return;
        }
        const code = (error as { code?: string })?.code;
        let codeKey = 'invalid-credentials';
        if (code === 'auth/too-many-requests') codeKey = 'too-many-requests';
        else if (code === 'auth/network-request-failed' || code === 'unavailable') codeKey = 'network-failed';
        else if (code !== 'auth/invalid-credential' && code !== 'auth/user-not-found' && code !== 'auth/wrong-password') {
          codeKey = backendError(error);
        }
        setErrorCode(codeKey);
        const msg = codeKey === 'invalid-credentials'
          ? (currentLang === 'ar' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : translateText('The email or password is incorrect.'))
          : translateText(codeKey);
        showToast.error(msg);
        return;
      }
      if (!session) {
        setBusy(false);
        setErrorCode('invalid-credentials');
        showToast.error(currentLang === 'ar' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : translateText('The email or password is incorrect.'));
        return;
      }
      if (session.user.mfaEnabled && !auth.impersonation) {
        setBusy(false);
        setPendingMfaSession(session);
        setMfaCode('');
        setErrorCode(null);
        return;
      }
      await finishSignIn(session);
    })();
  };

  return <main lang={currentLang} dir={currentLang === 'ar' ? 'rtl' : 'ltr'} className="login-page grid min-h-[100dvh] bg-[#f7f8fc] text-slate-900 dark:bg-[#10111b] dark:text-white lg:grid-cols-2">
    <section className="login-form-side flex min-h-[100dvh] flex-col justify-between bg-white px-5 py-4 dark:bg-[#141520] sm:px-9 lg:px-12 xl:px-16">
      {/* Top Header Bar with Brand and Controls */}
      <header className="login-top-bar flex items-center justify-between w-full">
        <a href="/auth/login" aria-label={translateText("Upklick home")} className="login-brand flex items-center gap-2">
          <span className="login-brand-mark grid h-9 w-9 place-items-center rounded-xl font-bold text-white shadow-lg" style={{ background: 'var(--ws-accent, #7C3AED)', boxShadow: '0 7px 20px var(--ws-glow, rgba(124,58,237,0.22))' }}><img src="/upclick-mark.svg" width="36" height="36" alt=""/></span>
          <span className="login-brand-word text-[22px] font-extrabold tracking-[-1.5px] text-slate-900 dark:text-white">{translateText("Upklick")}<span style={{ color: 'var(--ws-accent, #7C3AED)' }}>.</span></span>
        </a>

        {/* Top Controls: Language Dropdown (AR/EN/NL/DE) & Dark/Light Mode Switcher */}
        <div className="login-controls flex items-center gap-2">
          {/* Landing page shortcut */}
          <Link to="/" className="login-theme-btn login-landing-btn grid h-8 w-8 place-items-center rounded-xl border border-slate-200 bg-slate-50/90 text-slate-600 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#191a27] dark:text-slate-300 dark:hover:bg-slate-800 shadow-sm transition-all active:scale-95" aria-label={translateText("View Landing Page")} title={translateText("View Landing Page")}>
            <Globe size={16} aria-hidden="true" />
          </Link>
          <LanguageSwitcher onLanguageChange={handleLanguageChange} />

          {/* Theme Switcher */}
          <button
            type="button"
            onClick={handleThemeToggle}
            aria-label={translateText(currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')}
            className="login-theme-btn grid h-8 w-8 place-items-center rounded-xl border border-slate-200 bg-slate-50/90 text-slate-600 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#191a27] dark:text-amber-400 dark:hover:bg-slate-800 shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            {currentTheme === 'dark' ? (
              <Sun size={16} className="text-amber-400 transition-transform hover:rotate-45" />
            ) : (
              <Moon size={16} className="text-slate-600 transition-transform -rotate-12 hover:rotate-0" />
            )}
          </button>
        </div>
      </header>


      {/* Main Form Content with clean top spacing without dead space */}
      <motion.div className="login-form-content mx-auto mt-4 sm:mt-6 mb-auto w-full max-w-md py-1" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .42, ease: 'easeOut' }}>
        <div className="login-heading mb-6">
          <div className="login-tenant-pill mb-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>{translateText(isPortalInvite ? " CUSTOMER ACCESS PORTAL" : " WELCOME TO UPKLICK")}</div>
          <h1 className="text-3xl font-bold tracking-[-1.2px] text-slate-900 dark:text-white">{translateText(isPortalInvite ? "Access your purchases" : "Welcome back")}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-300">{translateText(isPortalInvite ? "Sign in with your email and password to open your purchased courses, files, and services." : "Sign in to keep your business moving.")}</p>
        </div>

        {(location.state as { passwordUpdated?: boolean } | null)?.passwordUpdated && (
          <p role="status" className="mb-4 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-soft)] px-3.5 py-3 text-xs text-[var(--gp-text)]">
            {currentLang === 'ar'
              ? 'تم تحديث كلمة المرور. يرجى تسجيل الدخول بكلمة المرور الجديدة.'
              : translateText('Password updated. Sign in with your new password.')}
          </p>
        )}

        {displayError && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-5 text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 shadow-sm"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
            <span>{displayError}</span>
          </motion.div>
        )}

        {pendingMfaSession ? (
          <form onSubmit={e => void submitMfa(e)} className="login-fields space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-3 text-xs leading-5 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
              {currentLang === 'ar'
                ? 'تم تفعيل المصادقة الثنائية لهذا الحساب. أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة أو رمز الاسترداد.'
                : translateText('Two-factor authentication is enabled on this account. Enter your 6-digit authenticator code or a backup code.')}
            </div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {translateText('Verification code')}
              <span className="login-input-wrap mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition dark:border-slate-700 dark:bg-[#191a27]">
                <Shield size={17} className="shrink-0 text-slate-400" />
                <input
                  className="w-full border-0 bg-transparent text-sm font-normal tracking-widest text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
                  type="text"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  placeholder={translateText('123456 or XXXX-XXXX')}
                  value={mfaCode}
                  onChange={event => {
                    setMfaCode(event.target.value);
                    if (errorCode) setErrorCode(null);
                  }}
                />
              </span>
            </label>
            <button className="login-submit flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition active:scale-[0.99] disabled:cursor-wait disabled:opacity-80" type="submit" disabled={busy || !mfaCode.trim()}>
              {busy ? <><LoaderCircle size={17} className="animate-spin" />{translateText('Verifying…')}</> : translateText('Verify & continue')}
            </button>
            <button type="button" className="login-demo-btn flex h-11 w-full items-center justify-center rounded-xl border px-4 text-xs font-semibold transition" onClick={() => void cancelMfa()}>
              {translateText('Use a different account')}
            </button>
          </form>
        ) : (
        <form onSubmit={submit} className="login-fields space-y-4">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">{translateText(isPortalInvite ? "Email address" : "Work email")}<span className="login-input-wrap mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition dark:border-slate-700 dark:bg-[#191a27]">
              <Mail size={17} className="shrink-0 text-slate-400"/><input className="w-full border-0 bg-transparent text-sm font-normal text-slate-900 outline-none placeholder:text-slate-400 dark:text-white" type="email" required autoComplete="username" placeholder={translateText("you@yourbusiness.com")} value={email} onInvalid={handleEmailInvalid} onChange={event => { event.currentTarget.setCustomValidity(''); setEmail(event.target.value); if (errorCode) setErrorCode(null); }}/>
            </span>
          </label>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">{translateText("Password")}<span className="login-input-wrap mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 transition dark:border-slate-700 dark:bg-[#191a27]">
              <LockKeyhole size={17} className="shrink-0 text-slate-400"/><input className="w-full border-0 bg-transparent text-sm font-normal text-slate-900 outline-none placeholder:text-slate-400 dark:text-white" type={showPassword ? 'text' : 'password'} required minLength={6} autoComplete="current-password" placeholder={translateText("Enter your password")} value={password} onInvalid={handlePasswordInvalid} onChange={event => { event.currentTarget.setCustomValidity(''); setPassword(event.target.value); if (errorCode) setErrorCode(null); }}/><button type="button" aria-label={translateText(showPassword ? 'Hide password' : 'Show password')} onClick={() => setShowPassword(!showPassword)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700"><>{localizeNode(showPassword ? <EyeOff size={17}/> : <Eye size={17}/>)}</></button>
            </span>
          </label>
          <div className="login-options flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-xs">
            <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer"><input type="checkbox" className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 dark:bg-[#191a27]"/>{translateText(" Keep me signed in")}</label>
            <button
              type="button"
              onClick={() => navigate(isPortalInvite ? '/forgot-password?' + new URLSearchParams({ portal: '1', email, redirect: requestedReturnTo }) : '/forgot-password')}
              className="login-forgot-btn font-medium transition-colors"
            >
              {translateText("Forgot password?")}
            </button>
          </div>
          <button className="login-submit flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition active:scale-[0.99] disabled:cursor-wait disabled:opacity-80" type="submit" disabled={busy}>
            {localizeNode(busy ? <><LoaderCircle size={17} className="animate-spin"/>{translateText(" Signing you in…")}</> : <>{translateText(isPortalInvite ? "Sign in to Customer Portal " : "Sign in to your workspace ")}<ArrowRight size={16} className={currentLang === 'ar' ? 'rotate-180' : undefined}/></>)}
          </button>
        </form>
        )}

        {!isPortalInvite && (
          <button type="button" disabled={busy} onClick={() => startDemoSession('/dashboard')} className="login-demo-btn mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition disabled:opacity-80">
            <ArrowRight size={16} className={currentLang === 'ar' ? 'rotate-180' : undefined}/>{translateText('Try Demo Account')}
          </button>
        )}

        <div className="login-trust mt-6 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-300"><BadgeCheck size={15} className="text-emerald-500"/><span>{translateText(isPortalInvite ? "Encrypted access to your purchased library" : "Secure access to your workspace")}</span></div>
      </motion.div>

      <footer className="login-footer flex flex-wrap items-center justify-between gap-y-2 text-[11px] text-slate-400 dark:text-slate-400 mt-6">
        <span>© 2026 UpKlick</span>
        <LegalLinks language={currentLang} />
        <Link to="/data-deletion">{translateText("Data Deletion")}</Link>
      </footer>
    </section>

    <motion.aside className="login-showcase relative hidden min-h-[100dvh] overflow-hidden bg-[#201d3b] text-white lg:flex lg:flex-col lg:justify-between lg:px-10 lg:py-8 xl:px-14" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .6 }}>
      <div className="login-showcase-backdrop pointer-events-none absolute inset-0"/>
      <div className="pointer-events-none absolute -right-40 -top-48 h-[560px] w-[560px] rounded-full border border-white/[.06] shadow-[0_0_0_50px_rgba(255,255,255,.025),0_0_0_110px_rgba(255,255,255,.018)]"/>
      <div className="login-showcase-header relative z-10 flex items-center justify-between"><div className="login-showcase-brand flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 font-bold text-white ring-1 ring-white/15"><img src="/upclick-mark.svg" width="36" height="36" alt=""/></span><span className="text-lg font-bold tracking-[-1px]">{translateText("Upklick")}<span className="login-showcase-dot">.</span></span></div><span className="login-showcase-badge flex items-center gap-2 rounded-full border border-white/10 bg-white/[.06] px-3 py-1.5 text-[10px] font-medium tracking-wide text-slate-100"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/>{translateText(" YOUR BUSINESS, IN SYNC")}</span></div>

      <div className="login-showcase-content relative z-10 mx-auto my-auto w-full max-w-xl py-9">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .12, duration: .55 }}>
          <div className="login-showcase-eyebrow mb-4 flex items-center gap-2 text-[10px] font-semibold tracking-[.2em]"><Sparkles size={14}/>{translateText(" THE BUSINESS OPERATING SYSTEM")}</div>
          <h2 className="text-4xl font-semibold leading-[1.08] tracking-[-1.6px] xl:text-[48px]">{translateText("More focus.")}<br/><span className="login-showcase-highlight">{translateText("Less busywork.")}</span></h2>
          <p className="login-hero-description mt-4 max-w-md text-sm leading-6 text-indigo-100/90 dark:text-slate-100 font-normal">{translateText("One calm workspace to capture leads, keep conversations moving, and grow your business with confidence.")}</p>
        </motion.div>

        <motion.div className="login-preview mt-8 rounded-2xl border border-white/15 bg-white/[.08] p-4 shadow-[0_24px_80px_rgba(5,4,20,.32)] backdrop-blur-md xl:p-5" initial={{ opacity: 0, y: 18, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: .24, duration: .55 }}>
          <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2"><span className="login-preview-icon grid h-8 w-8 place-items-center rounded-lg"><LayoutDashboard size={16}/></span><span><b className="block text-xs font-semibold">{translateText("Workspace overview")}</b><small className="mt-0.5 block text-[10px] text-indigo-100/55">{translateText("Tuesday, October 14")}</small></span></div><button type="button" className="rounded-lg border border-white/10 bg-white/[.06] px-2.5 py-1.5 text-[10px] text-indigo-100/70">{translateText("This month⌄")}</button></div>
          <div className="grid grid-cols-3 gap-2.5">
            <PreviewMetric label="New leads" value="1,284" change="+18.2%" icon={Users}/><PreviewMetric label="Bookings" value="48" change="+12.8%" icon={CalendarDays}/><PreviewMetric label="Revenue" value="$24.6k" change="+24.5%" icon={Activity}/>
          </div>
          <div className="login-recent mt-3 rounded-xl border border-white/10 bg-[#17152d]/40 p-3">
          <div className="login-recent-title mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold text-white/90">{translateText("Recent momentum")}</span><span className="flex items-center gap-1 text-[10px] text-emerald-300"><ArrowUpRight size={12}/>{translateText(" Trending up")}</span></div>
            <div className="login-chart flex h-[68px] items-end gap-1.5">{localizeNode([30,42,36,54,45,61,48,72,58,82,68,96,76,100,82,92,74,100,86,100].map((height,index)=><i key={index} style={{ height: `${height}%` }} className={`flex-1 rounded-t-[3px] ${index>14 ? 'is-peak' : ''}`}/>))}</div>
            <div className="login-chart-labels mt-2 flex justify-between text-[9px] text-indigo-100/45"><span>{translateText("Oct 1")}</span><span>{translateText("Oct 7")}</span><span>{translateText("Oct 14")}</span><span>{translateText("Oct 21")}</span><span>{translateText("Oct 31")}</span></div>
          </div>
          <div className="login-team-row mt-3 flex items-center justify-between border-t border-white/10 pt-3"><div className="flex items-center gap-2"><span className="login-team-avatars flex -space-x-2"><i className="grid h-6 w-6 place-items-center rounded-full border-2 border-[#0F172A] bg-orange-200 text-[8px] font-bold not-italic text-orange-900">{translateText("SC")}</i><i className="grid h-6 w-6 place-items-center rounded-full border-2 border-[#0F172A] bg-sky-200 text-[8px] font-bold not-italic text-sky-900">{translateText("MJ")}</i><i className="grid h-6 w-6 place-items-center rounded-full border-2 border-[#0F172A] bg-emerald-200 text-[8px] font-bold not-italic text-emerald-900">{translateText("PP")}</i></span><span className="text-[10px] text-indigo-100/65">{translateText("Your team is on top of it")}</span></div><span className="login-health flex items-center gap-1.5 text-[10px] text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/>{translateText(" All systems go")}</span></div>
        </motion.div>

        <div className="login-showcase-proof mt-5 flex items-center gap-2 text-[11px] text-indigo-100/60"><Check size={14} className="text-emerald-300"/>{translateText(" Leads, conversations, bookings, and payments work together.")}</div>
      </div>
      <div className="login-showcase-footer relative z-10 flex items-center justify-between border-t border-white/10 pt-4 text-[10px] text-indigo-100/45">
        <span>{translateText("Built for the people building what’s next.")}</span>
        <div className="flex items-center gap-2.5">
          <Link to="/terms-of-service" className="hover:text-white transition-colors underline-offset-2 hover:underline">
            {translateText("Terms")}
          </Link>
          <span>•</span>
          <Link to="/privacy" className="hover:text-white transition-colors underline-offset-2 hover:underline">
            {translateText("Privacy")}
          </Link>
          <span>•</span>
          <Link to="/data-deletion" className="hover:text-white transition-colors underline-offset-2 hover:underline">
            {translateText("Data Deletion")}
          </Link>
          <span>•</span>
          <span className="flex items-center gap-1.5"><Shield size={12}/>{translateText("Your data stays yours")}</span>
        </div>
      </div>
    </motion.aside>
  </main>;
};

function PreviewMetric({ label, value, change, icon: Icon }: { label: string; value: string; change: string; icon: React.ElementType }) {
  useUILanguage();
  return <div className="login-preview-metric min-w-0 rounded-xl border border-white/10 bg-white/[.06] p-2.5 xl:p-3"><div className="flex items-center justify-between"><span className="text-[9px] font-medium text-indigo-100/60">{localizeNode(label)}</span><Icon size={13} className="login-preview-metric-icon"/></div><b className="mt-2 block truncate text-base font-semibold tracking-tight xl:text-lg">{localizeNode(value)}</b><span className="mt-0.5 block text-[9px] text-emerald-300">{localizeNode(change)}{translateText(" this month")}</span></div>;
}
