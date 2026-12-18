import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, getDoc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { store, type RootState } from '../store';
import { beginActivation, endActivation } from './session';
import type { Role, Tenant } from '../types/auth';
import type { Invite } from '../pages/onboarding/onboarding-store';
import { auth, backendError, callBackend, db, primaryDb, sendOfficialPasswordResetEmail } from './firebase';
import { isOwnedSwitchAccount } from './switchAccountOwnership';
import { translateTextForLanguage } from '../i18n/display';

const links = new Map<string, string>();
const linkRequests = new Map<string, Promise<string>>();
export function activationUrl(id: string) { return links.get(id) ?? ''; }
export function cacheActivationLink(id: string, link?: string) {
  if (id && link) links.set(id, link);
}

export function generateActivationLink(id: string, email: string): string {
  const origin = typeof window !== 'undefined' && window.location.origin ? window.location.origin : 'http://localhost:5173';
  return `${origin}/auth/reset-password?email=${encodeURIComponent(email)}&mode=activation&id=${encodeURIComponent(id)}`;
}

export async function getActivationLink(id: string, fallbackEmail?: string): Promise<string> {
  const existing = links.get(id);
  if (existing) return existing;

  const pending = linkRequests.get(id);
  if (pending) return pending;
  const request = callBackend<{ link: string }>('manageUser', { operation: 'activationLink', id })
    .then(result => {
      links.set(id, result.link);
      return result.link;
    })
    .catch(async err => {
      let email = (fallbackEmail || '').trim().toLowerCase();
      if (!email) {
        try {
          const snap = await getDoc(doc(primaryDb, 'users', id));
          const data = snap.data();
          email = String(data?.email || data?.contactEmail || '').trim().toLowerCase();
        } catch {
          // Ignore fallback lookup error
        }
      }
      if (email) {
        const fallback = generateActivationLink(id, email);
        links.set(id, fallback);
        return fallback;
      }
      throw err;
    })
    .finally(() => {
      linkRequests.delete(id);
    });
  linkRequests.set(id, request);
  return request;
}

export interface ActivationResult {
  success: boolean;
  user: {
    id: string;
    email: string;
    name: string;
    avatar?: string;
  };
  role: Role;
  tenant: Tenant | null;
  token: string;
  planAssigned?: boolean;
}

export type ActivationErrorCode = 'EXISTING_ACCOUNT' | 'NO_INVITE' | 'LOOKUP_BLOCKED' | 'DEACTIVATED' | 'AUTH_FAILED' | 'WRITE_FAILED';

const ACTIVATION_MESSAGES: Record<ActivationErrorCode, { en: string; ar: string }> = {
  EXISTING_ACCOUNT: {
    en: 'This email already has an account. We sent a password setup email: set your password there, then press Continue to come back and finish activation.',
    ar: 'هذا البريد الإلكتروني مسجل مسبقًا. أرسلنا رسالة لتعيين كلمة المرور: عيّن كلمة المرور من خلالها، ثم اضغط "متابعة" للعودة وإكمال التفعيل.',
  },
  NO_INVITE: {
    en: 'No pending invitation was found for this email. Ask your administrator for a new invitation.',
    ar: 'لم يتم العثور على دعوة معلقة لهذا البريد الإلكتروني. اطلب دعوة جديدة من المسؤول.',
  },
  LOOKUP_BLOCKED: {
    en: 'Your invitation could not be read due to workspace security permissions. Ask your administrator to update access permissions, then try again.',
    ar: 'تعذرت قراءة دعوتك بسبب صلاحيات أمان مساحة العمل. اطلب من المسؤول تحديث صلاحيات الوصول ثم حاول مرة أخرى.',
  },
  DEACTIVATED: {
    en: 'This account has been deactivated. Contact your administrator.',
    ar: 'تم إيقاف هذا الحساب. تواصل مع المسؤول.',
  },
  AUTH_FAILED: {
    en: 'We could not verify your account. Open the latest activation link and try again.',
    ar: 'تعذر التحقق من حسابك. افتح أحدث رابط تفعيل وحاول مرة أخرى.',
  },
  WRITE_FAILED: {
    en: 'Your account could not be activated. Please try again or contact your administrator.',
    ar: 'تعذر تفعيل حسابك. حاول مرة أخرى أو تواصل مع المسؤول.',
  },
};

export class ActivationError extends Error {
  code: ActivationErrorCode;
  constructor(code: ActivationErrorCode) {
    super(code);
    this.name = 'ActivationError';
    this.code = code;
  }
  localizedMessage() {
    const lang = store.getState().ui.language;
    return lang === 'ar' ? ACTIVATION_MESSAGES[this.code].ar : translateTextForLanguage(ACTIVATION_MESSAGES[this.code].en, lang);
  }
}

export function isEmailExistsError(error: unknown): boolean {
  const code = (error as { code?: string })?.code || '';
  const message = String((error as { message?: string })?.message || '');
  return code === 'auth/email-already-in-use' || message.includes('EMAIL_EXISTS');
}

/** Complete a server-provisioned invitation after a successful password sign-in. */
export async function activateInvitedUser(params: {
  email: string;
  id?: string;
  password: string;
  afterReset?: boolean;
}): Promise<ActivationResult> {
  const email = params.email.trim().toLowerCase();
  if (!email) throw new ActivationError('NO_INVITE');
  beginActivation();
  try {
    let user;
    try {
      user = (await signInWithEmailAndPassword(auth, email, params.password)).user;
    } catch {
      if (!params.afterReset) {
        const sent = await sendOfficialPasswordResetEmail(email, generateActivationLink(params.id || '', email) + '&stage=finish');
        if (sent) throw new ActivationError('EXISTING_ACCOUNT');
      }
      throw new ActivationError('AUTH_FAILED');
    }
    const callRes = await callBackend<{ id?: string; status?: string; tenantId?: string; planAssigned?: boolean }>('activateUser', {});
    const profile = (await getDoc(doc(db, 'users', user.uid))).data();
    if (!profile || profile.status !== 'Active') throw new ActivationError('WRITE_FAILED');
    return {
      success: true,
      user: { id: user.uid, email, name: profile.name || email.split('@')[0], avatar: profile.avatar },
      role: profile.role as Role,
      tenant: { id: profile.tenantId, name: profile.tenantName || 'Your workspace' },
      token: await user.getIdToken(true),
      planAssigned: !!callRes?.planAssigned,
    };
  } catch (error) {
    try { await signOut(auth); } catch { /* noop */ }
    if (error instanceof ActivationError) throw error;
    if ((error as { code?: string }).code === 'functions/permission-denied') throw new ActivationError('DEACTIVATED');
    throw new ActivationError('WRITE_FAILED');
  } finally {
    await endActivation();
  }
}

export async function manageAccount(operation: string, data: Record<string, unknown>) {
  const result = await callBackend<{ id?: string; link?: string; alreadyExists?: boolean; status?: Invite['status']; tenantId?: string; emailSent?: boolean; emailError?: string }>('manageUser', { ...data, operation });
  if (result.id && result.link) links.set(result.id, result.link);
  return result;
}

export type ActivationEmailDelivery = { sent: boolean; channel: 'platform' | 'firebase' | 'none'; error: string };

/**
 * Real activation email delivery. The platform SES result reported by the backend is
 * authoritative; when it could not send, fall back to Firebase Auth's official
 * password-setup email (which returns to the activation finish step). Only reports
 * `sent: true` when a provider actually accepted the message.
 */
export async function deliverActivationEmail(params: { id: string; email: string; platformSent?: boolean; platformError?: string; resend?: boolean }): Promise<ActivationEmailDelivery> {
  let platformSent = Boolean(params.platformSent);
  let platformError = params.platformError || '';
  if (params.resend) {
    try {
      const result = await manageAccount('sendActivationEmail', { id: params.id });
      platformSent = Boolean(result.emailSent);
      platformError = result.emailError || '';
    } catch (error) {
      platformSent = false;
      platformError = backendError(error);
    }
  }
  if (platformSent) return { sent: true, channel: 'platform', error: '' };
  const email = params.email.trim().toLowerCase();
  if (email && await sendOfficialPasswordResetEmail(email, generateActivationLink(params.id, email) + '&stage=finish')) {
    // Firebase's password-setup email generated a new one-time oobCode; replace any older cached oobCode
    // with the direct activation finish URL so we never display an invalidated pre-fallback oobCode.
    links.set(params.id, generateActivationLink(params.id, email));
    return { sent: true, channel: 'firebase', error: '' };
  }
  return { sent: false, channel: 'none', error: platformError || 'The activation email could not be sent.' };
}

const warmAdminUsersCache = new Map<string, Invite[]>();

export function useAdminUsers(ownedOnly = false) {
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);
  const uid = useSelector((state: RootState) => state.auth.impersonation?.user.id ?? state.auth.user?.id);
  const effectiveRole = impersonation?.role ?? role;
  const scope = JSON.stringify([uid, effectiveRole, ownedOnly]);
  const [state, setState] = useState<{ scope: string; invites: Invite[]; loading: boolean; error: string }>(() => {
    const cached = warmAdminUsersCache.get(scope);
    return { scope, invites: cached ?? [], loading: !cached, error: '' };
  });

  useEffect(() => {
    if (!uid || (effectiveRole !== 'ADMIN' && effectiveRole !== 'SUPER_ADMIN')) {
      setState({ scope, invites: [], loading: false, error: '' });
      return;
    }

    const cached = warmAdminUsersCache.get(scope);
    if (cached) {
      setState({ scope, invites: cached, loading: false, error: '' });
    }

    const usersCol = collection(primaryDb, 'users');

    // SUPER_ADMIN views platform-wide accounts (or owned accounts when ownedOnly is true)
    if (effectiveRole === 'SUPER_ADMIN') {
      let active = true;
      const settle = window.setTimeout(() => {
        if (active) setState(prev => (prev.loading ? { ...prev, scope, loading: false } : prev));
      }, 4500);
      const mapDocs = (docs: Array<{ id: string; data: () => Record<string, any> }>) =>
        docs.flatMap(item => {
          const data = item.data();
          if (data.activatedUid || data.deletedAt) return [];
          if (ownedOnly && item.id === uid) return [];
          return [{ ...data, email: data.email || data.contactEmail || '', id: item.id } as Invite];
        });
      if (typeof getDocs === 'function') {
        void getDocs(usersCol)
          .then(snap => {
            if (!active) return;
            const items = mapDocs(snap.docs);
            warmAdminUsersCache.set(scope, items);
            setState({ scope, invites: items, loading: false, error: '' });
          })
          .catch(() => {});
      }
      const unsubscribe = onSnapshot(
        usersCol,
        snapshot => {
          if (!active) return;
          const items = mapDocs(snapshot.docs);
          warmAdminUsersCache.set(scope, items);
          setState({ scope, invites: items, loading: false, error: '' });
        },
        error => {
          if (!active) return;
          const message = backendError(error);
          setState(prev => ({ scope, invites: prev.scope === scope ? prev.invites : [], loading: false, error: message }));
        },
      );
      return () => {
        active = false;
        window.clearTimeout(settle);
        unsubscribe();
      };
    }

    // STRICT PER-ADMIN ISOLATION (effectiveRole === 'ADMIN'):
    // Query only accounts owned by this Admin across indexed ownership fields; never download or expose other admins' users.
    const ownershipFields = ['supportParentId', 'billingOwnerId', 'createdBy', 'ownerId'] as const;
    const buckets = new Map<string, Map<string, Record<string, any>>>();
    const succeededFields = new Set<string>();
    const pendingFields = new Set<string>(ownershipFields);
    let lastError = '';
    let active = true;

    const publish = (forceSettle = false) => {
      if (!active) return;
      const merged = new Map<string, Invite>();
      for (const bucket of buckets.values()) {
        for (const [docId, data] of bucket.entries()) {
          if (docId === uid || data.activatedUid || data.deletedAt) continue;
          const normRole = String(data.role || '').trim().toUpperCase();
          const isOwnedSubAdmin =
            normRole === 'ADMIN' &&
            Boolean(data.parentAdminId && data.parentAdminId === uid);
          if (normRole && normRole !== 'USER' && normRole !== 'AGENCY' && !isOwnedSubAdmin) continue;
          if (data.defaultAgencyFor && data.defaultAgencyFor !== uid) continue;
          if (!isOwnedSubAdmin && !isOwnedSwitchAccount(uid, data)) continue;
          merged.set(docId, {
            ...data,
            email: data.email || data.contactEmail || '',
            id: docId,
          } as Invite);
        }
      }
      if (forceSettle || pendingFields.size === 0 || merged.size > 0) {
        const list = [...merged.values()];
        if (pendingFields.size === 0 || list.length > 0) {
          warmAdminUsersCache.set(scope, list);
        }
        setState({
          scope,
          invites: list,
          loading: false,
          error: list.length > 0 || succeededFields.size > 0 ? '' : lastError,
        });
      }
    };

    const settleTimer = window.setTimeout(() => {
      publish(true);
    }, 4500);

    if (typeof getDocs === 'function') {
      for (const field of ownershipFields) {
        void getDocs(query(usersCol, where(field, '==', uid)))
          .then(snap => {
            if (!active || buckets.has(field)) return;
            const map = new Map<string, Record<string, any>>();
            snap.docs.forEach(d => map.set(d.id, d.data()));
            buckets.set(field, map);
            succeededFields.add(field);
            pendingFields.delete(field);
            publish();
          })
          .catch(() => {});
      }
    }

    const unsubs = ownershipFields.map(field =>
      onSnapshot(
        query(usersCol, where(field, '==', uid)),
        snapshot => {
          const map = new Map<string, Record<string, any>>();
          snapshot.docs.forEach(d => map.set(d.id, d.data()));
          buckets.set(field, map);
          succeededFields.add(field);
          pendingFields.delete(field);
          lastError = '';
          publish();
        },
        error => {
          pendingFields.delete(field);
          lastError = backendError(error);
          publish();
        },
      ),
    );

    return () => {
      active = false;
      window.clearTimeout(settleTimer);
      unsubs.forEach(fn => fn());
    };
  }, [effectiveRole, uid, ownedOnly, scope]);

  if (state.scope === scope) return state;
  const cached = warmAdminUsersCache.get(scope);
  return { invites: cached ?? [], loading: !cached, error: '' };
}
