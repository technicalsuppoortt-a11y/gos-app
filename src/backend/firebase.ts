import { deleteApp, getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { doc, getFirestore, initializeFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { getStorage } from 'firebase/storage';
import publicDefaults from './gos-public-config.json';
import { showToast } from '../utils/toast';
import i18n from '../i18n/i18n';
import { translateText } from '../i18n/display';

const env = import.meta.env;
const publicConfig: FirebaseOptions = publicDefaults;
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || publicConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || publicConfig.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || publicConfig.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || publicConfig.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || env.VITE_FIREBASE_MESSAGE_SENDER_ID || publicConfig.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || publicConfig.appId,
  ...(env.VITE_FIREBASE_MEASUREMENT_ID ? { measurementId: env.VITE_FIREBASE_MEASUREMENT_ID } : {}),
};

function initDb(app = firebaseApp) {
  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      experimentalLongPollingOptions: { timeoutSeconds: 10 },
    });
  } catch {
    return getFirestore(app);
  }
}

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const primaryAuth = getAuth(firebaseApp);
export const primaryDb = initDb(firebaseApp);
export let auth = primaryAuth;
export let db = primaryDb;
export let storage = getStorage(firebaseApp);
export const primaryFunctions = getFunctions(firebaseApp, env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1');
if (env.VITE_USE_FIREBASE_EMULATORS === 'true' || env.VITE_FUNCTIONS_EMULATOR_PORT) {
  try {
    connectFunctionsEmulator(
      primaryFunctions,
      env.VITE_FUNCTIONS_EMULATOR_HOST || '127.0.0.1',
      Number(env.VITE_FUNCTIONS_EMULATOR_PORT || 5001),
    );
  } catch {
    /* Emulator already connected */
  }
}
export let functions = primaryFunctions;
export function setBackendContext(app = firebaseApp) {
  auth = getAuth(app);
  db = initDb(app);
  storage = getStorage(app);
  functions = getFunctions(app, env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1');
}

/**
 * Client-side user creation without logging out the active admin.
 * Uses a temporary secondary FirebaseApp instance to register the credentials.
 */
export async function createClientAuthUser(
  email: string,
  temporaryPassword?: string
): Promise<{ uid: string; email: string; tempPass?: string; alreadyExists?: boolean }> {
  const tempPass = temporaryPassword || ('Temp_' + crypto.randomUUID().slice(0, 8) + 'Aa1!');
  const secondaryAppName = `invite_app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email.trim().toLowerCase(), tempPass);
    const uid = cred.user.uid;
    await signOut(secondaryAuth);
    await deleteApp(secondaryApp);
    return { uid, email: cred.user.email || email, tempPass, alreadyExists: false };
  } catch (error: any) {
    try {
      await deleteApp(secondaryApp);
    } catch {}
    const errCode = error?.code || '';
    const errMsg = String(error?.message || '');
    if (errCode === 'auth/email-already-in-use' || errMsg.includes('EMAIL_EXISTS')) {
      return { uid: '', email, alreadyExists: true };
    }
    throw error;
  }
}

/**
 * Provisions or updates a workspace team member's Firebase Auth credentials and
 * user profile document using an isolated secondary FirebaseApp so the active
 * workspace owner remains signed in.
 */
export async function provisionTeamMemberAuth(options: {
  email: string;
  password?: string;
  previousPassword?: string;
  displayName?: string;
  userProfile?: Record<string, unknown>;
}): Promise<{ uid: string; email: string; alreadyExists?: boolean; passwordUpdated?: boolean }> {
  const cleanEmail = options.email.trim().toLowerCase();
  const targetPassword = options.password?.trim() || options.previousPassword?.trim() || '';
  if (!targetPassword) {
    return { uid: '', email: cleanEmail };
  }

  const secondaryAppName = `team_prov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);
  const secondaryDb = initDb(secondaryApp);

  try {
    let uid = '';
    let alreadyExists = false;
    let passwordUpdated = false;

    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, targetPassword);
      uid = cred.user.uid;
      passwordUpdated = true;
      if (options.displayName) {
        await updateProfile(cred.user, { displayName: options.displayName }).catch(() => null);
      }
      if (options.userProfile) {
        await setDoc(
          doc(secondaryDb, 'users', uid),
          { ...options.userProfile, id: uid, uid },
          { merge: true },
        ).catch(() => null);
      }
    } catch (createErr: any) {
      const errCode = createErr?.code || '';
      const errMsg = String(createErr?.message || '');
      if (errCode === 'auth/email-already-in-use' || errMsg.includes('EMAIL_EXISTS')) {
        alreadyExists = true;
        let signedInUser = null;
        try {
          const signCred = await signInWithEmailAndPassword(secondaryAuth, cleanEmail, targetPassword);
          signedInUser = signCred.user;
          uid = signedInUser.uid;
          passwordUpdated = true;
        } catch {
          if (
            options.previousPassword &&
            options.previousPassword.trim() &&
            options.previousPassword.trim() !== targetPassword
          ) {
            try {
              const prevCred = await signInWithEmailAndPassword(
                secondaryAuth,
                cleanEmail,
                options.previousPassword.trim(),
              );
              signedInUser = prevCred.user;
              uid = signedInUser.uid;
              if (options.password?.trim()) {
                await updatePassword(signedInUser, options.password.trim());
                passwordUpdated = true;
              }
            } catch {
              // Existing account has different password
            }
          }
        }

        if (signedInUser && uid) {
          if (options.displayName) {
            await updateProfile(signedInUser, { displayName: options.displayName }).catch(() => null);
          }
          if (options.userProfile) {
            await setDoc(
              doc(secondaryDb, 'users', uid),
              { ...options.userProfile, id: uid, uid },
              { merge: true },
            ).catch(() => null);
          }
        }
      } else {
        throw createErr;
      }
    }

    await signOut(secondaryAuth).catch(() => null);
    await deleteApp(secondaryApp).catch(() => null);
    return { uid, email: cleanEmail, alreadyExists, passwordUpdated };
  } catch (error) {
    await signOut(secondaryAuth).catch(() => null);
    await deleteApp(secondaryApp).catch(() => null);
    throw error;
  }
}

/**
 * Triggers the official password setup/reset email using the Firebase Auth SDK.
 * `continueUrl` is where Firebase's "Continue" button sends the user after they set the password.
 */
export async function sendOfficialPasswordResetEmail(email: string, continueUrl?: string): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  try {
    await sendPasswordResetEmail(primaryAuth, cleanEmail, { url: continueUrl || `${origin}/auth/login` });
    return true;
  } catch {
    try {
      await sendPasswordResetEmail(primaryAuth, cleanEmail);
      return true;
    } catch (e) {
      console.warn('sendPasswordResetEmail notice:', e);
      return false;
    }
  }
}

function msgByLang(copy: { en: string; ar: string; nl: string; de: string }): string {
  const lang = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase();
  if (lang.startsWith('ar')) return copy.ar;
  if (lang.startsWith('nl')) return copy.nl;
  if (lang.startsWith('de')) return copy.de;
  return copy.en;
}

function unwrapRawErrorMessage(raw: string): string {
  let text = String(raw || '').trim();
  if (!text) return '';
  if (text.startsWith('{') || text.includes('"error"')) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(text.slice(start, end + 1));
        const nested = parsed?.error?.message || parsed?.message;
        if (typeof nested === 'string' && nested.trim()) {
          text = nested.trim();
        }
      } catch {
        /* keep original string */
      }
    }
  }
  text = text
    .replace(/^FirebaseError:\s*/i, '')
    .replace(/\s*\((?:functions|firestore|auth|storage)\/[a-z-]+\)\.?$/i, '')
    .replace(/\s*\[\d{3}\]\.?$/g, '')
    .trim();
  return text;
}

export async function callBackend<T>(name: string, data: unknown, timeout?: number, transport = functions): Promise<T> {
  try {
    return (await httpsCallable<unknown, T>(transport, name, timeout === undefined ? undefined : { timeout })(data)).data;
  } catch (error) {
    const { code, details } = (error ?? {}) as { code?: string; details?: { creditBucket?: 'ai' | 'email'; shared?: boolean; accountRole?: string } };
    if (code === 'functions/resource-exhausted' && details?.creditBucket && !details.shared) {
      const url = details.accountRole === 'ADMIN' ? '/admin/plans?area=mine' : details.accountRole === 'SUPER_ADMIN' ? '/super-admin/plans' : '/dashboard/settings/billing';
      showToast.creditLimit(backendError(error), url, details.creditBucket);
    }
    throw error;
  }
}

export function backendError(error: unknown): string {
  const errObj = (error ?? {}) as {
    code?: string;
    details?: { code?: string; scope?: string; creditBucket?: 'ai' | 'email'; shared?: boolean };
  };
  const code = errObj.code;
  const detailCode = errObj.details?.code;
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const cleanMessage = unwrapRawErrorMessage(rawMessage);
  const lower = cleanMessage.toLowerCase();

  if (code === 'auth/invalid-credential') {
    return msgByLang({
      en: 'The email or password is incorrect.',
      ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      nl: 'Het e-mailadres of wachtwoord is onjuist.',
      de: 'Die E-Mail-Adresse oder das Passwort ist falsch.',
    });
  }
  if (detailCode === 'EMAIL_ALREADY_EXISTS_IN_SCOPE') {
    return msgByLang({
      en: 'This email address is already registered under this admin.',
      ar: 'هذا البريد الإلكتروني مسجّل بالفعل تحت نفس المسؤول.',
      nl: 'Dit e-mailadres is al geregistreerd onder deze beheerder.',
      de: 'Diese E-Mail-Adresse ist bereits unter diesem Administrator registriert.',
    });
  }
  if (detailCode === 'EMAIL_ALREADY_REGISTERED_GLOBALLY') {
    return msgByLang({
      en: 'This email address is already registered to another account on the platform. Please sign in with it or use a different email address.',
      ar: 'هذا البريد الإلكتروني مسجّل بالفعل في حساب آخر على المنصة. يرجى تسجيل الدخول به أو استخدام بريد إلكتروني مختلف.',
      nl: 'Dit e-mailadres is al geregistreerd bij een ander account op het platform. Log hiermee in of gebruik een ander e-mailadres.',
      de: 'Diese E-Mail-Adresse ist bereits für ein anderes Konto auf der Plattform registriert. Bitte melden Sie sich damit an oder verwenden Sie eine andere E-Mail-Adresse.',
    });
  }
  if (
    code === 'auth/email-already-in-use' ||
    code === 'auth/email-already-exists' ||
    ((code === 'already-exists' || code === 'functions/already-exists') &&
      /email|account|invitation|belongs to/i.test(lower))
  ) {
    return msgByLang({
      en: 'This email is already registered with an existing account. Please use a different email address.',
      ar: 'هذا البريد الإلكتروني مسجل بحساب موجود بالفعل. يرجى استخدام بريد إلكتروني آخر.',
      nl: 'Dit e-mailadres is al gekoppeld aan een bestaand account. Gebruik een ander e-mailadres.',
      de: 'Diese E-Mail-Adresse ist bereits für ein bestehendes Konto registriert. Bitte verwenden Sie eine andere E-Mail-Adresse.',
    });
  }
  if (code === 'auth/too-many-requests') {
    return msgByLang({
      en: 'Too many attempts. Please try again later.',
      ar: 'محاولات كثيرة جداً. يرجى المحاولة لاحقاً.',
      nl: 'Te veel pogingen. Probeer het later opnieuw.',
      de: 'Zu viele Versuche. Bitte versuchen Sie es später erneut.',
    });
  }
  if (/firestore.*could not be reached|firestore.*unavailable|cannot reach.*firestore/i.test(lower)) {
    return msgByLang({
      en: 'Could not reach the cloud database right now. Please check your connection and try again.',
      ar: 'تعذّر الاتصال بقاعدة البيانات حالياً. يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
      nl: 'Kan de clouddatabase momenteel niet bereiken. Controleer uw verbinding en probeer het opnieuw.',
      de: 'Die Cloud-Datenbank konnte derzeit nicht erreicht werden. Bitte prüfen Sie Ihre Verbindung und versuchen Sie es erneut.',
    });
  }
  if (['auth/network-request-failed', 'unavailable', 'deadline-exceeded', 'functions/unavailable', 'functions/deadline-exceeded'].includes(code ?? '')) {
    return msgByLang({
      en: 'Connection interrupted. Please check your internet connection and try again.',
      ar: 'انقطع الاتصال مؤقتاً. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.',
      nl: 'Verbinding onderbroken. Controleer uw internetverbinding en probeer het opnieuw.',
      de: 'Verbindung unterbrochen. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.',
    });
  }
  if (code === 'unauthenticated' || code === 'functions/unauthenticated' || code === 'auth/requires-recent-login') {
    return msgByLang({
      en: 'Your session has expired. Please sign in again to continue.',
      ar: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى للمتابعة.',
      nl: 'Uw sessie is verlopen. Meld u opnieuw aan om door te gaan.',
      de: 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an, um fortzufahren.',
    });
  }
  if (
    (code === 'functions/resource-exhausted' || code === 'resource-exhausted') &&
    (errObj.details?.creditBucket || /insufficient.*credit|not enough.*credit|out of.*credit|credit balance|activate a plan|shared.*credit/i.test(cleanMessage))
  ) {
    if (errObj.details?.shared) {
      return msgByLang({
        en: 'Shared AI credits are exhausted. Ask your Platform Admin to top up credits or renew the active plan.',
        ar: 'نفد رصيد الذكاء الاصطناعي المشترك. يرجى التواصل مع مسؤول المنصة لشحن الرصيد أو تجديد الباقة.',
        nl: 'Gedeelde AI-tegoeden zijn opgebruikt. Vraag uw platformbeheerder om tegoed aan te vullen.',
        de: 'Das gemeinsame KI-Guthaben ist aufgebraucht. Bitten Sie Ihren Plattform-Administrator um eine Aufladung.',
      });
    }
    return msgByLang({
      en: 'You do not have enough available credits for this action. Please top up your credits or upgrade your plan.',
      ar: 'لا يتوفر لديك رصيد كافٍ لإتمام هذه العملية. يرجى شحن الرصيد أو ترقية باقتك الحالية.',
      nl: 'U heeft onvoldoende beschikbaar tegoed voor deze actie. Vul uw tegoed aan of upgrade uw abonnement.',
      de: 'Sie haben nicht genügend verfügbares Guthaben für diese Aktion. Bitte laden Sie Ihr Guthaben auf oder upgraden Sie Ihren Tarif.',
    });
  }
  if (
    /ai generation is unavailable|ai service is configured|ai service has not been configured/i.test(lower) ||
    cleanMessage === 'FAILED_PRECONDITION'
  ) {
    return msgByLang({
      en: 'AI generation is temporarily unavailable right now. Please try again in a moment.',
      ar: 'خدمة الإنشاء بالذكاء الاصطناعي غير متاحة مؤقتاً. يرجى المحاولة مرة أخرى بعد لحظات.',
      nl: 'AI-generatie is momenteel tijdelijk niet beschikbaar. Probeer het zo opnieuw.',
      de: 'Die KI-Generierung ist vorübergehend nicht verfügbar. Bitte versuchen Sie es gleich erneut.',
    });
  }
  if (
    /resource has been exhausted|check quota|maximum allowed size|document.*too large|exceeds the maximum size/i.test(lower) ||
    code === 'resource-exhausted' ||
    code === 'functions/resource-exhausted'
  ) {
    if (/maximum allowed size|document.*too large|exceeds the maximum size/i.test(lower)) {
      return msgByLang({
        en: 'This item contains media that is too large to save directly. Try using smaller or compressed images.',
        ar: 'حجم الصور أو المرفقات كبير جداً للحفظ المباشر. يرجى استخدام صور أصغر حجماً والمحاولة مرة أخرى.',
        nl: 'Dit item bevat media die te groot zijn om op te slaan. Gebruik kleinere of gecomprimeerde afbeeldingen.',
        de: 'Dieses Element enthält zu große Mediendateien. Bitte verwenden Sie kleinere oder komprimierte Bilder.',
      });
    }
    return msgByLang({
      en: 'Cloud capacity limit reached for this request. Please retry in a moment or remove large embedded media.',
      ar: 'تم الوصول إلى الحد المسموح لهذه العملية مؤقتاً. يرجى المحاولة بعد لحظات أو تقليل حجم الوسائط المرفقة.',
      nl: 'Capaciteitslimiet bereikt voor dit verzoek. Probeer het zo opnieuw of verklein grote mediabestanden.',
      de: 'Kapazitätsgrenze für diese Anfrage erreicht. Bitte versuchen Sie es gleich erneut oder verkleinern Sie große Mediendateien.',
    });
  }
  if (code === 'permission-denied' || code === 'functions/permission-denied') {
    return msgByLang({
      en: 'You do not have permission to perform this action.',
      ar: 'ليست لديك الصلاحية لتنفيذ هذا الإجراء.',
      nl: 'U heeft geen toestemming om deze actie uit te voeren.',
      de: 'Sie haben keine Berechtigung, diese Aktion auszuführen.',
    });
  }
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
    return msgByLang({
      en: 'This reset link has expired or has already been used. Request a new link.',
      ar: 'انتهت صلاحية رابط إعادة التعيين أو تم استخدامه مسبقاً. يرجى طلب رابط جديد.',
      nl: 'Deze herstellink is verlopen of al gebruikt. Vraag een nieuwe link aan.',
      de: 'Dieser Link zum Zurücksetzen ist abgelaufen oder wurde bereits verwendet. Fordern Sie einen neuen Link an.',
    });
  }
  if (code === 'functions/internal' || code === 'internal' || lower === 'internal' || rawMessage.includes('CORS') || rawMessage.includes('Failed to fetch')) {
    return msgByLang({
      en: 'The service is temporarily unavailable. Please try again shortly.',
      ar: 'الخدمة غير متاحة مؤقتاً. يرجى المحاولة مرة أخرى بعد قليل.',
      nl: 'De service is tijdelijk niet beschikbaar. Probeer het binnenkort opnieuw.',
      de: 'Der Dienst ist vorübergehend nicht verfügbar. Bitte versuchen Sie es in Kürze erneut.',
    });
  }
  if (cleanMessage) {
    return translateText(cleanMessage);
  }
  return msgByLang({
    en: 'The action could not be completed. Please try again.',
    ar: 'تعذّر إكمال الإجراء. يرجى المحاولة مرة أخرى.',
    nl: 'De actie kon niet worden voltooid. Probeer het opnieuw.',
    de: 'Die Aktion konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.',
  });
}
