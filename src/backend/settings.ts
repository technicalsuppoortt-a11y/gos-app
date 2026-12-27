import { EmailAuthProvider, multiFactor, reauthenticateWithCredential, updatePassword, updateProfile, verifyBeforeUpdateEmail } from 'firebase/auth';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, orderBy, query, setDoc, where } from 'firebase/firestore';
import { auth, backendError, callBackend, db, provisionTeamMemberAuth } from './firebase';
import { store } from '../store';
import { updateTenantProfile, updateUserProfile } from '../store/slices/authSlice';
import { personalPreferencesRef, profileSettingsRef, type PersonalPreferences } from './workspacePreferences';
import { showToast } from '../utils/toast';
import {
  ALL_SHIFT_DAYS,
  buildTabPermissionsMap,
  defaultSupportShiftSchedule,
  defaultWorkspaceTimezone,
  modulePermissions,
  type DayCode,
  type SupportShiftSchedule,
} from '../pages/settings/localState';
import { pushWorkspaceNotification } from './notifications';

export async function firebaseSettingsRequest<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to continue.');
  try {
    if (path === '/security' && method === 'GET') {
      let mfaEnabled = multiFactor(user).enrolledFactors.length > 0;
      let backupCodesRemaining = 0;
      try {
        const mfaStatus = await callBackend<{ enabled?: boolean; backupCodesRemaining?: number }>('mfaService', { operation: 'status' });
        mfaEnabled = mfaEnabled || Boolean(mfaStatus?.enabled);
        backupCodesRemaining = Number(mfaStatus?.backupCodesRemaining || 0);
      } catch {
        try {
          const userSnap = await getDoc(doc(db, 'users', user.uid));
          if (userSnap.exists() && userSnap.data()?.mfa === true) mfaEnabled = true;
        } catch {
          /* ignore */
        }
      }
      return {
        sessions: [{ id: 'current', device: 'This browser', lastActive: user.metadata.lastSignInTime ?? 'Active now', current: true }],
        history: user.metadata.lastSignInTime ? [`${user.metadata.lastSignInTime} · Last cloud sign-in`] : [],
        mfa: mfaEnabled,
        backupCodesRemaining,
      } as T;
    }
    if (path === '/security/password' && method === 'POST') {
      if (store.getState().auth.impersonation) throw new Error('Return to your own account to change your password.');
      const data = body as { currentPassword: string; newPassword: string };
      if (typeof data?.currentPassword !== 'string' || typeof data?.newPassword !== 'string'
        || !data.currentPassword || data.newPassword.length < 8 || data.currentPassword === data.newPassword) {
        throw new Error('Enter your current password and a different new password of at least 8 characters.');
      }
      if (!user.email) throw new Error('This account does not have a password sign-in.');
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, data.currentPassword));
      if (auth.currentUser !== user) throw new Error('The signed-in account changed.');
      // Keep Phoenix password sign-in from replacing a password managed in Upklick.
      const accountRef = doc(db, 'users', user.uid);
      if ((await getDoc(accountRef)).data()?.phoenixUid) {
        await setDoc(doc(db, 'users', user.uid, 'preferences', 'passwordPolicy'), { localPassword: true });
      }
      if (auth.currentUser !== user) throw new Error('The signed-in account changed.');
      await updatePassword(user, data.newPassword);
      return { message: 'Your sign-in password was updated.' } as T;
    }
    if (path.startsWith('/security/')) throw new Error('This security feature requires additional authentication configuration.');
    const session = store.getState().auth;
    const isImpersonatedFallback = Boolean(session.impersonation && session.user?.id && session.user.id !== user.uid);
    const targetUid = isImpersonatedFallback ? session.user!.id : user.uid;

    const [actorDoc, targetDoc] = await Promise.all([
      getDoc(doc(db, 'users', user.uid)).catch(() => null),
      targetUid === user.uid ? Promise.resolve(null) : getDoc(doc(db, 'users', targetUid)).catch(() => null),
    ]);
    const actorProfile = actorDoc?.data();
    const profile = (targetUid === user.uid ? actorProfile : targetDoc?.data()) ?? actorProfile;
    const actorRoleUpper = String(actorProfile?.role ?? session.impersonation?.role ?? session.role ?? '').toUpperCase();
    const roleUpper = String(profile?.role ?? session.role ?? '').toUpperCase();
    const isPlatformAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(actorRoleUpper) || ['ADMIN', 'SUPER_ADMIN'].includes(roleUpper);

    if (isImpersonatedFallback && !isPlatformAdmin) {
      throw new Error('Sign in to your account to update these settings.');
    }

    let scope =
      (session.user?.id === targetUid && session.tenant?.id ? session.tenant.id : '') ||
      (typeof profile?.tenantId === 'string' ? profile.tenantId : '');
    if (!scope) {
      try {
        const tenantSnap = await getDoc(doc(db, 'tenants', targetUid));
        if (tenantSnap.exists()) scope = targetUid;
      } catch {
        // ignore
      }
    }
    if (!scope && isPlatformAdmin && !session.impersonation && roleUpper !== 'USER') {
      scope = 'platform';
    }
    if (!scope && profile?.status === 'Active') {
      scope = `workspace-${targetUid}`;
    }
    if (!scope) scope = `workspace-${targetUid}`;

    let isMember = false, hasMemberDoc = false;
    let memberRole = '';
    let memberPermissions: string[] = [];
    try {
      const [mSnap1, mSnap2] = await Promise.all([
        getDoc(doc(db, 'tenants', scope, 'members', user.uid)).catch(() => null),
        getDoc(doc(db, 'settings', `team_${scope}`, 'members', user.uid)).catch(() => null),
      ]);
      const mData = mSnap2?.exists() ? mSnap2.data() : mSnap1?.exists() ? mSnap1.data() : null;
      if (mData && !mData.deleted) {
        hasMemberDoc = true;
        isMember = mData?.active !== false;
        memberRole = String(mData?.role ?? '');
        memberPermissions = Array.isArray(mData?.allowedModules)
          ? mData.allowedModules
          : Array.isArray(mData?.permissions)
          ? mData.permissions
          : [];
      }
    } catch {
      // member check non-fatal for admins
    }

    let isTenantOwner =
      !hasMemberDoc ||
      ['Owner', 'owner'].includes(memberRole) ||
      scope === user.uid ||
      scope === `workspace-${user.uid}` ||
      scope === profile?.tenantId ||
      (session.user?.id === user.uid && scope === session.tenant?.id);
    let cachedTenantData: Record<string, any> | null = null;
    let tenantSnapFetched = false;
    try {
      const tenantSnap = await getDoc(doc(db, 'tenants', scope));
      tenantSnapFetched = true;
      if (tenantSnap.exists()) {
        const tData = tenantSnap.data();
        cachedTenantData = tData;
        if (tData?.ownerUid || tData?.ownerId) {
          isTenantOwner =
            tData?.ownerUid === user.uid ||
            tData?.ownerId === user.uid ||
            profile?.ownerUid === user.uid ||
            ['Owner', 'owner'].includes(memberRole);
        }
      }
    } catch {
      // owner check non-fatal for admins
    }

    const settingsPermission =
      isPlatformAdmin ||
      isTenantOwner ||
      ['Owner', 'Admin', 'Manager', 'owner', 'admin', 'manager'].includes(memberRole) ||
      memberPermissions.includes('*') ||
      memberPermissions.includes('settings') ||
      memberPermissions.includes('settings:team');

    if (path !== '/settings' && !settingsPermission && !isMember && !isPlatformAdmin) {
      throw new Error('You do not have permission for this action.');
    }

    // Preserve compatibility with settings already saved by the former callable and mirror for both Normal & Agency users.
    const key = `gos-settings-v1:${scope}:${targetUid}`;
    const ref = profileSettingsRef(scope, targetUid);
    const profileMirrorRef = doc(db, 'settings', `userProfile_${scope}_${targetUid}`);
    const businessMirrorRef = doc(db, 'settings', `workspaceBusiness_${scope}`);
    const integrations = collection(db, 'tenants', scope, 'integrations');
    const credentialRef = (memberId: string) => doc(db, 'settings', `team_${scope}`, 'credentials', memberId);
    if (path === '/settings') {
      const formatMemberSince = (raw: unknown): string => {
        if (!raw) return '';
        const d =
          raw instanceof Date
            ? raw
            : typeof (raw as { toDate?: () => Date }).toDate === 'function'
              ? (raw as { toDate: () => Date }).toDate()
              : new Date(String(raw));
        if (Number.isNaN(d.getTime())) return typeof raw === 'string' ? raw : '';
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      };
      const authoritativeEmail = String(
        profile?.email ||
          profile?.contactEmail ||
          (targetUid === user.uid ? user.email : '') ||
          session.user?.email ||
          ''
      ).trim();
      const authoritativeMemberSince = formatMemberSince(
        profile?.created ||
          profile?.activatedAt ||
          profile?.createdAt ||
          profile?.invitedAt ||
          profile?.updatedAt ||
          (targetUid === user.uid ? user.metadata?.creationTime : '') ||
          user.metadata?.creationTime
      );

      if (method === 'GET') {
        const [saved, profileMirrorSnap, businessMirrorSnap, tenantDocSnap, connections] = await Promise.all([
          targetUid === user.uid
            ? getDoc(ref).catch(error => {
                if ((error as { code?: string }).code !== 'permission-denied') throw error;
                return null;
              })
            : Promise.resolve(null),
          getDoc(profileMirrorRef).catch(() => null),
          getDoc(businessMirrorRef).catch(() => null),
          tenantSnapFetched ? Promise.resolve(null) : getDoc(doc(db, 'tenants', scope)).catch(() => null),
          getDocs(integrations).catch(error => {
            if ((error as { code?: string }).code !== 'permission-denied') throw error;
            return null;
          }),
        ]);
        const primaryUpdated = String(saved?.data()?.updatedAt ?? '');
        const savedData = (saved?.data()?.value ?? {}) as Record<string, any>;
        const mirrorProfileDoc = profileMirrorSnap?.exists() ? profileMirrorSnap.data() : null;
        const mirrorBusinessDoc = businessMirrorSnap?.exists() ? businessMirrorSnap.data() : null;
        const tenantDocData = cachedTenantData ?? (tenantDocSnap?.exists() ? tenantDocSnap.data() : null);

        const baseProfile: Record<string, any> =
          mirrorProfileDoc?.profile && String(mirrorProfileDoc.updatedAt ?? '') >= primaryUpdated
            ? { ...(savedData.profile ?? {}), ...mirrorProfileDoc.profile }
            : { ...(mirrorProfileDoc?.profile ?? {}), ...(savedData.profile ?? {}) };

        const baseBusiness: Record<string, any> =
          mirrorBusinessDoc?.business && String(mirrorBusinessDoc.updatedAt ?? '') >= primaryUpdated
            ? { ...(savedData.business ?? {}), ...mirrorBusinessDoc.business }
            : { ...(mirrorBusinessDoc?.business ?? {}), ...(savedData.business ?? {}) };

        const resolvedProfile: Record<string, unknown> = {
          ...baseProfile,
          name:
            (typeof baseProfile.name === 'string' && baseProfile.name.trim()) ||
            profile?.name ||
            session.user?.name ||
            '',
          email:
            (typeof baseProfile.email === 'string' && baseProfile.email.trim()) ||
            authoritativeEmail,
          photo:
            typeof baseProfile.photo === 'string' && baseProfile.photo
              ? baseProfile.photo
              : profile?.avatar || session.user?.avatar || '',
          memberSince:
            (typeof baseProfile.memberSince === 'string' && baseProfile.memberSince.trim()) ||
            authoritativeMemberSince,
        };

        const resolvedBusiness: Record<string, unknown> = {
          ...baseBusiness,
          ...(typeof baseBusiness.name === 'string' && baseBusiness.name.trim()
            ? { name: baseBusiness.name.trim() }
            : typeof tenantDocData?.name === 'string' && tenantDocData.name.trim()
              ? { name: tenantDocData.name.trim() }
              : typeof profile?.tenantName === 'string' && profile.tenantName.trim()
                ? { name: profile.tenantName.trim() }
                : {}),
          ...(typeof baseBusiness.email === 'string' && baseBusiness.email.trim()
            ? { email: baseBusiness.email.trim() }
            : authoritativeEmail
              ? { email: authoritativeEmail }
              : {}),
        };

        const savedIntegrations = Object.fromEntries(
          Object.entries((savedData.integrations ?? {}) as Record<string, Record<string, unknown>>).map(([id, item]) => [id, integrationState(item ?? {})]),
        );
        const connectionMap = Object.fromEntries((connections?.docs ?? []).map(item => [item.id, integrationState(item.data())]));
        return {
          ...savedData,
          ...(mirrorProfileDoc?.payment && !savedData.payment ? { payment: mirrorProfileDoc.payment } : {}),
          profile: resolvedProfile,
          business: resolvedBusiness,
          integrations: { ...savedIntegrations, ...connectionMap },
          hasSavedProfile: Boolean(savedData.profile || mirrorProfileDoc?.profile),
        } as T;
      }

      if (!['PATCH', 'POST'].includes(method)) throw new Error('This settings action is not supported.');
      const data = body as {
        profile?: Record<string, unknown>;
        business?: Record<string, unknown>;
        payment?: Record<string, unknown>;
        personalPreferences?: PersonalPreferences;
        emailChangeRequested?: boolean;
      };
      if (typeof data?.profile?.name !== 'string' || typeof data?.business?.name !== 'string') {
        throw new Error('Enter your profile and business details.');
      }

      const submittedEmail = typeof data.profile.email === 'string' ? data.profile.email.trim() : '';
      const preservedEmail = submittedEmail || authoritativeEmail;
      const nextProfile: Record<string, unknown> = {
        ...data.profile,
        name: data.profile.name.trim() || profile?.name || session.user?.name || '',
        email: preservedEmail,
        memberSince:
          (typeof data.profile.memberSince === 'string' && data.profile.memberSince.trim()) ||
          authoritativeMemberSince,
      };
      const nextBusiness: Record<string, unknown> = {
        ...data.business,
        name: data.business.name.trim(),
        email:
          (typeof data.business.email === 'string' && data.business.email.trim()) ||
          preservedEmail,
      };

      const shouldVerifyNewEmail =
        data.emailChangeRequested === true &&
        !session.impersonation &&
        targetUid === user.uid &&
        Boolean(submittedEmail) &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submittedEmail) &&
        Boolean(authoritativeEmail) &&
        submittedEmail.toLowerCase() !== authoritativeEmail.toLowerCase();

      if (shouldVerifyNewEmail) {
        await verifyBeforeUpdateEmail(user, submittedEmail);
        showToast.info('Verify the email sent to your new address to complete the change.');
      }

      const now = new Date().toISOString();
      const coreWrites: Promise<unknown>[] = [
        setDoc(
          profileMirrorRef,
          {
            profile: nextProfile,
            ...(data.payment ? { payment: data.payment } : {}),
            tenantId: scope,
            userId: targetUid,
            updatedAt: now,
            updatedBy: user.uid,
          },
          { merge: true }
        ),
        setDoc(
          businessMirrorRef,
          {
            business: nextBusiness,
            tenantId: scope,
            updatedAt: now,
            updatedBy: user.uid,
          },
          { merge: true }
        ),
      ];

      if (targetUid === user.uid) {
        coreWrites.push(
          setDoc(
            ref,
            {
              key,
              value: {
                profile: nextProfile,
                business: nextBusiness,
                ...(data.payment ? { payment: data.payment } : {}),
              },
              updatedAt: now,
              updatedBy: user.uid,
            },
            { merge: true }
          )
        );
      }

      const coreResults = await Promise.allSettled(coreWrites);
      if (coreResults.every(r => r.status === 'rejected')) {
        throw (coreResults[0] as PromiseRejectedResult).reason;
      }

      // Secondary sync writes (non-blocking if restricted by legacy rules before rule deploy)
      const syncWrites: Promise<unknown>[] = [
        setDoc(
          doc(db, 'tenants', scope),
          { name: nextBusiness.name, updatedAt: now },
          { merge: true }
        ).catch(() => {}),
      ];
      if (targetUid === user.uid) {
        syncWrites.push(
          setDoc(
            doc(db, 'users', user.uid),
            {
              name: nextProfile.name,
              ...(typeof nextProfile.photo === 'string' ? { avatar: nextProfile.photo } : {}),
            },
            { merge: true }
          ).catch(() => {})
        );
        if (data.personalPreferences && Object.keys(data.personalPreferences).length) {
          syncWrites.push(
            setDoc(personalPreferencesRef(user.uid), data.personalPreferences, { merge: true }).catch(() => {
              const legacySafe: Record<string, unknown> = { ...data.personalPreferences };
              if (legacySafe.language && !['en', 'ar', 'nl', 'de'].includes(String(legacySafe.language))) {
                delete legacySafe.language;
              }
              return Object.keys(legacySafe).length
                ? setDoc(personalPreferencesRef(user.uid), legacySafe, { merge: true }).catch(() => {})
                : undefined;
            })
          );
        }
      } else if (data.personalPreferences && Object.keys(data.personalPreferences).length) {
        syncWrites.push(
          setDoc(
            doc(db, 'settings', `personalPreferences_${targetUid}`),
            { ...data.personalPreferences, updatedAt: now, updatedBy: user.uid },
            { merge: true }
          ).catch(() => {})
        );
      }
      await Promise.allSettled(syncWrites);

      store.dispatch(
        updateUserProfile({
          name: nextProfile.name as string,
          ...(preservedEmail ? { email: preservedEmail } : {}),
          ...(typeof nextProfile.photo === 'string' ? { avatar: nextProfile.photo } : {}),
        }),
      );
      if (typeof nextBusiness.name === 'string' && nextBusiness.name) {
        store.dispatch(updateTenantProfile({ name: nextBusiness.name }));
      }
      // Firestore is authoritative: an Auth display-name refresh cannot undo a saved profile.
      if (!session.impersonation && targetUid === user.uid) {
        try {
          await updateProfile(user, {
            displayName: nextProfile.name as string,
            ...(typeof nextProfile.photo === 'string' ? { photoURL: nextProfile.photo } : {}),
          });
        } catch {
          /* Retry on a later profile save. */
        }
      }
      return { success: true, profile: nextProfile, business: nextBusiness } as T;
    }

    if (path === '/team' && method === 'GET') {
      const allModuleIds = modulePermissions.map(m => m.id);
      const mergedMap = new Map<string, Record<string, unknown>>();
      try {
        const [tenantMembers, settingsMembers] = await Promise.all([
          getDocs(collection(db, 'tenants', scope, 'members')).catch(() => null),
          getDocs(collection(db, 'settings', `team_${scope}`, 'members')).catch(() => null),
        ]);
        for (const docSnap of tenantMembers?.docs ?? []) {
          const d = docSnap.data();
          if (d?.deleted) continue;
          mergedMap.set(docSnap.id, {
            name: docSnap.id === user.uid ? profile?.name ?? user.displayName ?? '' : '',
            email: docSnap.id === user.uid ? user.email ?? '' : '',
            ...d,
            id: docSnap.id,
          });
        }
        for (const docSnap of settingsMembers?.docs ?? []) {
          const d = docSnap.data();
          if (d?.deleted) {
            mergedMap.delete(docSnap.id);
            continue;
          }
          const prev = mergedMap.get(docSnap.id) ?? {};
          mergedMap.set(docSnap.id, {
            name: docSnap.id === user.uid ? profile?.name ?? user.displayName ?? '' : '',
            email: docSnap.id === user.uid ? user.email ?? '' : '',
            ...prev,
            ...d,
            id: docSnap.id,
          });
        }
      } catch {
        // ignore read errors
      }

      // Ensure workspace owner is always present in the list
      if (isTenantOwner && !mergedMap.has(user.uid)) {
        mergedMap.set(user.uid, {
          id: user.uid,
          name: profile?.name || user.displayName || session.user?.name || user.email?.split('@')[0] || 'Workspace Owner',
          email: user.email || profile?.email || session.user?.email || '',
          role: 'Owner',
          isOwner: true,
          active: true,
          preset: 'full',
          permissions: allModuleIds,
          allowedModules: allModuleIds,
          tabPermissions: buildTabPermissionsMap(allModuleIds),
        });
      }

      // Deduplicate by email (preferring owner or most recently updated record)
      const byEmail = new Map<string, Record<string, unknown>>();
      for (const item of mergedMap.values()) {
        const em = String(item.email ?? '').trim().toLowerCase();
        const key = em || String(item.id ?? '');
        const existing = byEmail.get(key);
        if (!existing) {
          byEmail.set(key, item);
        } else {
          const itemIsOwner = item.role === 'Owner' || item.isOwner;
          const existingIsOwner = existing.role === 'Owner' || existing.isOwner;
          if (itemIsOwner && !existingIsOwner) {
            byEmail.set(key, item);
          } else if (
            !existingIsOwner &&
            String(item.updatedAt ?? '') >= String(existing.updatedAt ?? '')
          ) {
            byEmail.set(key, { ...existing, ...item });
          }
        }
      }

      const list = Array.from(byEmail.values()).sort((a, b) => {
        const aOwner = a.role === 'Owner' || a.isOwner ? 0 : 1;
        const bOwner = b.role === 'Owner' || b.isOwner ? 0 : 1;
        return aOwner - bOwner;
      });
      return { members: list } as T;
    }

    if ((path === '/team' && method === 'POST') || (/^\/team\/[^/]+$/.test(path) && (method === 'PATCH' || method === 'POST'))) {
      if (!settingsPermission) {
        throw new Error('Only workspace owners and administrators can manage team members.');
      }
      const raw = (body ?? {}) as Record<string, unknown>;
      const isUpdate = path.startsWith('/team/');
      const requestedMemberId = isUpdate
        ? decodeURIComponent(path.slice('/team/'.length))
        : String(raw.id || crypto.randomUUID());
      const name = String(raw.name || '').trim();
      const email = String(raw.email || '').trim().toLowerCase();
      const role = String(raw.role || 'Manager').trim();
      const active = raw.active !== false;
      const preset = typeof raw.preset === 'string' ? raw.preset : undefined;
      const rawPassword = typeof raw.password === 'string' ? raw.password.trim() : '';

      if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('Enter a valid full name and email address.');
      }

      // Check existing member doc if updating
      let existingData: Record<string, any> | null = null;
      if (isUpdate) {
        const [ex1, ex2] = await Promise.all([
          getDoc(doc(db, 'settings', `team_${scope}`, 'members', requestedMemberId)).catch(() => null),
          getDoc(doc(db, 'tenants', scope, 'members', requestedMemberId)).catch(() => null),
        ]);
        existingData = (ex1?.exists() ? ex1.data() : ex2?.exists() ? ex2.data() : null) ?? null;
      }

      // Kept apart from the member record, which the whole team can read. Records saved before this
      // still hold the password themselves until the next save moves it.
      const credentialSnap = isUpdate ? await getDoc(credentialRef(requestedMemberId)).catch(() => null) : null;
      const storedPassword = credentialSnap?.data()?.authPassword ?? existingData?.authPassword;
      const previousPassword = typeof storedPassword === 'string' ? storedPassword.trim() : '';

      if (!isUpdate && rawPassword.length < 6) {
        throw new Error('Please enter a login password (at least 6 characters) for the team member.');
      }
      if (rawPassword && rawPassword.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }

      const rawPerms = Array.isArray(raw.allowedModules)
        ? (raw.allowedModules as string[])
        : Array.isArray(raw.permissions)
        ? (raw.permissions as string[])
        : [];
      const allowedModules = [...new Set(rawPerms.filter(item => typeof item === 'string'))];
      if (allowedModules.some(p => p.startsWith('settings:')) && !allowedModules.includes('settings')) {
        allowedModules.push('settings');
      }
      const tabPermissions =
        raw.tabPermissions && typeof raw.tabPermissions === 'object'
          ? (raw.tabPermissions as Record<string, boolean>)
          : buildTabPermissionsMap(allowedModules);

      const ownerId =
        (typeof profile?.ownerId === 'string' && profile.ownerId) ||
        (typeof profile?.ownerUid === 'string' && profile.ownerUid) ||
        user.uid;
      const ownerName =
        (typeof profile?.ownerName === 'string' && profile.ownerName) ||
        (typeof profile?.name === 'string' && profile.name) ||
        user.displayName ||
        session.user?.name ||
        user.email?.split('@')[0] ||
        'Workspace Owner';
      const ownerEmail =
        (typeof profile?.ownerEmail === 'string' && profile.ownerEmail) ||
        user.email ||
        (typeof profile?.email === 'string' && profile.email) ||
        session.user?.email ||
        '';
      const tenantName =
        (typeof profile?.tenantName === 'string' && profile.tenantName) ||
        session.tenant?.name ||
        `${ownerName}'s Workspace`;

      // A member cannot read the owner's profile, which is where the workspace's admin is written down.
      const workspaceAdminId = session.user?.billingOwnerId || session.user?.supportParentId || session.user?.workspaceAdminId || '';
      const now = new Date().toISOString();
      const effectivePassword = rawPassword || previousPassword;
      const existingEmailLower =
        typeof existingData?.email === 'string' ? existingData.email.trim().toLowerCase() : '';
      const emailChanged = !isUpdate || (existingEmailLower !== '' && existingEmailLower !== email);

      if (emailChanged) {
        if (ownerEmail && ownerEmail.trim().toLowerCase() === email) {
          throw Object.assign(new Error('This email already has an account.'), { code: 'already-exists' });
        }
        const emailLookupKey = email.replace(/[^a-z0-9@._-]/g, '_');
        const [teamLookupSnap, existingUsersSnap] = await Promise.all([
          getDoc(doc(db, 'settings', `teamMember_${emailLookupKey}`)).catch(() => null),
          getDocs(query(collection(db, 'users'), where('email', '==', email), limit(5))).catch(() => null),
        ]);
        if (teamLookupSnap?.exists()) {
          const lookupData = teamLookupSnap.data();
          if (
            !lookupData?.deleted &&
            lookupData?.id &&
            lookupData.id !== requestedMemberId
          ) {
            throw Object.assign(new Error('This email already has an account.'), { code: 'already-exists' });
          }
        }
        const existingAuthUid =
          typeof existingData?.authUid === 'string' ? existingData.authUid : '';
        const conflictingUser = existingUsersSnap?.docs.find(d => {
          if (d.id === requestedMemberId || (existingAuthUid && d.id === existingAuthUid)) return false;
          const uData = d.data();
          if (uData?.deleted || uData?.deletedAt) return false;
          return String(uData?.status || '').toLowerCase() !== 'deleted';
        });
        if (conflictingUser) {
          throw Object.assign(new Error('This email already has an account.'), { code: 'already-exists' });
        }
      }

      const userProfileForMember: Record<string, unknown> = {
        name,
        email,
        role: 'USER',
        teamRole: role,
        isTeamMember: true,
        status: active ? 'Active' : 'Suspended',
        active,
        tenantId: scope,
        tenantName,
        ownerId,
        ownerName,
        ownerEmail,
        allowedTabs: allowedModules,
        allowedModules,
        tabPermissions,
        updatedAt: now,
      };

      let provisionedUid =
        typeof existingData?.authUid === 'string' && existingData.authUid
          ? existingData.authUid
          : typeof raw.authUid === 'string' && raw.authUid
          ? raw.authUid
          : '';

      if (effectivePassword) {
        try {
          const prov = await provisionTeamMemberAuth({
            email,
            password: rawPassword || undefined,
            previousPassword: previousPassword || undefined,
            displayName: name,
            userProfile: userProfileForMember,
          });
          if (emailChanged && prov.alreadyExists) {
            throw Object.assign(new Error('This email already has an account.'), { code: 'already-exists' });
          }
          if (prov.uid) {
            provisionedUid = prov.uid;
          }
        } catch (provErr: any) {
          if (provErr?.code === 'already-exists') {
            throw provErr;
          }
          const msg = String(provErr?.message || '');
          if (msg.includes('weak-password')) {
            throw new Error('Password is too weak. Please enter at least 6 characters.');
          }
          if (msg.includes('invalid-email')) {
            throw new Error('Enter a valid email address.');
          }
          // Without a sign-in the member could not log in, so do not report a save that did not work.
          if (rawPassword || !provisionedUid) throw provErr;
        }
      }

      const isSupportConfiguration =
        role.toLowerCase() === 'support' || preset === 'support';
      const rawAllocNum = Number(raw.leadAllocationPercent);
      const leadAllocationPercent = Number.isFinite(rawAllocNum)
        ? Math.max(0, Math.min(100, Math.round(rawAllocNum)))
        : isSupportConfiguration
        ? Number(existingData?.leadAllocationPercent ?? 50)
        : undefined;

      let shiftSchedule: SupportShiftSchedule | undefined;
      if (raw.shiftSchedule && typeof raw.shiftSchedule === 'object') {
        const rs = raw.shiftSchedule as Partial<SupportShiftSchedule>;
        const validDays = Array.isArray(rs.days)
          ? rs.days.filter((d): d is DayCode => typeof d === 'string' && (ALL_SHIFT_DAYS as string[]).includes(d))
          : [];
        shiftSchedule = {
          enabled: rs.enabled !== false,
          days: validDays.length > 0 ? validDays : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'],
          startTime: typeof rs.startTime === 'string' && /^\d{2}:\d{2}$/.test(rs.startTime) ? rs.startTime : '09:00',
          endTime: typeof rs.endTime === 'string' && /^\d{2}:\d{2}$/.test(rs.endTime) ? rs.endTime : '17:00',
          timezone:
            typeof rs.timezone === 'string' && rs.timezone.trim()
              ? rs.timezone.trim()
              : defaultWorkspaceTimezone(),
        };
      } else if (isSupportConfiguration && existingData?.shiftSchedule) {
        shiftSchedule = existingData.shiftSchedule as SupportShiftSchedule;
      } else if (isSupportConfiguration) {
        shiftSchedule = defaultSupportShiftSchedule();
      }

      const finalMemberId = provisionedUid || requestedMemberId;

      const payload: Record<string, unknown> = {
        id: finalMemberId,
        ...(provisionedUid ? { authUid: provisionedUid } : {}),
        tenantId: scope,
        tenantName,
        ownerId,
        ownerName,
        ownerEmail,
        ...(workspaceAdminId ? { workspaceAdminId } : {}),
        name,
        email,
        role,
        active,
        status: active ? 'Active' : 'Inactive',
        isOwner: role.toLowerCase() === 'owner',
        ...(preset ? { preset } : {}),
        ...(effectivePassword ? { hasPassword: true } : {}),
        ...(leadAllocationPercent !== undefined ? { leadAllocationPercent } : {}),
        ...(shiftSchedule ? { shiftSchedule } : {}),
        permissions: allowedModules,
        allowedModules,
        tabPermissions,
        updatedAt: now,
        updatedBy: user.uid,
        deleted: false,
      };

      // If member ID changed to match Firebase Auth UID, remove old placeholder doc ID
      if (requestedMemberId && requestedMemberId !== finalMemberId) {
        await deleteDoc(doc(db, 'settings', `team_${scope}`, 'members', requestedMemberId)).catch(() => null);
        await deleteDoc(credentialRef(requestedMemberId)).catch(() => null);
      }

      if (effectivePassword) {
        await setDoc(credentialRef(finalMemberId), { authPassword: effectivePassword, updatedAt: now, updatedBy: user.uid });
      }
      const record = { ...payload, authPassword: deleteField() };
      await setDoc(doc(db, 'settings', `team_${scope}`, 'members', finalMemberId), record, { merge: true });

      // Write global lookup docs so resolveSession can always locate the team member's workspace & owner on login
      const emailKey = email.replace(/[^a-z0-9@._-]/g, '_');
      await Promise.all([
        setDoc(doc(db, 'settings', `teamMember_${emailKey}`), record, { merge: true }).catch(() => null),
        provisionedUid
          ? setDoc(doc(db, 'settings', `teamMemberUid_${provisionedUid}`), record, { merge: true }).catch(() => null)
          : Promise.resolve(null),
      ]);

      // Write audit log entry
      const auditId = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const actionVerb = isUpdate ? 'Updated' : 'Invited';
      const auditPayload = {
        id: auditId,
        type: 'team.member',
        description: `${actionVerb} ${name} (${email}) as ${role} (${allowedModules.filter(m => m !== 'settings').length} permissions)`,
        actorId: user.uid,
        createdAt: new Date().toLocaleString('en-GB'),
      };
      await setDoc(doc(db, 'settings', `team_${scope}`, 'auditLogs', auditId), auditPayload).catch(() => null);

      if (isSupportConfiguration && shiftSchedule) {
        const shiftSummary = `${shiftSchedule.days.join(', ')} · ${shiftSchedule.startTime}–${shiftSchedule.endTime} (${leadAllocationPercent ?? 0}%)`;
        const shiftSummaryAr = `${shiftSchedule.startTime}–${shiftSchedule.endTime} · نسبة التوزيع ${leadAllocationPercent ?? 0}%`;
        void pushWorkspaceNotification(scope, {
          type: 'shift.updated',
          category: 'Support',
          recipientIds: [finalMemberId, ownerId, 'owner'].filter(Boolean),
          recipientEmails: [email, ownerEmail].filter(Boolean),
          titleEn: isUpdate
            ? `Support shift updated: ${name}`
            : `Support agent configured: ${name}`,
          titleAr: isUpdate
            ? `تم تحديث جدول شيفت الدعم: ${name}`
            : `تمت تهيئة موظف الدعم: ${name}`,
          detailEn: `${active ? 'Active' : 'Inactive'} · ${shiftSummary}`,
          detailAr: `${active ? 'نشط' : 'غير نشط'} · ${shiftSummaryAr}`,
          deepLink: '/dashboard/settings/support-team',
          agentId: finalMemberId,
          agentName: name,
        });
      }

      return { success: true, member: payload } as T;
    }

    if (/^\/team\/[^/]+$/.test(path) && method === 'DELETE') {
      if (!settingsPermission) {
        throw new Error('Only workspace owners and administrators can remove team members.');
      }
      const memberId = decodeURIComponent(path.slice('/team/'.length));
      if (memberId === user.uid && isTenantOwner) {
        throw new Error('The workspace owner cannot be removed.');
      }

      const [existingSnap1, existingSnap2] = await Promise.all([
        getDoc(doc(db, 'settings', `team_${scope}`, 'members', memberId)).catch(() => null),
        getDoc(doc(db, 'tenants', scope, 'members', memberId)).catch(() => null),
      ]);
      const existingMember = existingSnap1?.data() ?? existingSnap2?.data() ?? null;
      const memberEmail = String(existingMember?.email ?? '').trim().toLowerCase();
      const memberAuthUid = String(existingMember?.authUid ?? memberId).trim();

      await Promise.all([
        deleteDoc(credentialRef(memberId)).catch(() => null),
        deleteDoc(doc(db, 'settings', `team_${scope}`, 'members', memberId)).catch(() =>
          setDoc(doc(db, 'settings', `team_${scope}`, 'members', memberId), { deleted: true, active: false, status: 'Inactive', updatedAt: new Date().toISOString() }, { merge: true }).catch(() => null)
        ),
        memberEmail
          ? setDoc(
              doc(db, 'settings', `teamMember_${memberEmail.replace(/[^a-z0-9@._-]/g, '_')}`),
              { deleted: true, active: false, status: 'Inactive', authPassword: deleteField(), updatedAt: new Date().toISOString() },
              { merge: true },
            ).catch(() => null)
          : Promise.resolve(null),
        memberAuthUid
          ? setDoc(
              doc(db, 'settings', `teamMemberUid_${memberAuthUid}`),
              { deleted: true, active: false, status: 'Inactive', authPassword: deleteField(), updatedAt: new Date().toISOString() },
              { merge: true },
            ).catch(() => null)
          : Promise.resolve(null),
      ]);

      const auditId = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const auditPayload = {
        id: auditId,
        type: 'team.member.removed',
        description: `Removed team member (${existingMember?.name || memberEmail || memberId})`,
        actorId: user.uid,
        createdAt: new Date().toLocaleString('en-GB'),
      };
      await setDoc(doc(db, 'settings', `team_${scope}`, 'auditLogs', auditId), auditPayload).catch(() => null);

      return { success: true } as T;
    }

    if (path === '/team/audit' || path === '/integrations/logs') {
      try {
        const [logs1, logs2] = await Promise.all([
          getDocs(query(collection(db, 'tenants', scope, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50))).catch(() => null),
          getDocs(query(collection(db, 'settings', `team_${scope}`, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50))).catch(() => null),
        ]);
        const seen = new Set<string>();
        const entries: string[] = [];
        for (const snap of [...(logs2?.docs ?? []), ...(logs1?.docs ?? [])]) {
          if (seen.has(snap.id)) continue;
          seen.add(snap.id);
          const d = snap.data();
          entries.push(`${d.createdAt ?? ''} · ${d.description ?? d.type ?? ''}`);
        }
        return { entries } as T;
      } catch {
        return { entries: [] } as T;
      }
    }
    const integrationMatch = /^\/integrations\/([\w-]+)(?:\/(authorize|test|settings))?$/.exec(path);
    if (integrationMatch) {
      const [, provider, action] = integrationMatch;
      const supportedUserProviders = new Set(['meta', 'whatsapp', 'gmail', 'google-calendar']);
      if (!action && method === 'GET') {
        const [directSnap, savedSnap] = await Promise.all([
          getDoc(doc(integrations, provider)).catch(() => null),
          getDoc(ref).catch(() => null),
        ]);
        const directData = directSnap?.exists?.() ? directSnap.data() : undefined;
        const savedProviderData = savedSnap?.data?.()?.value?.integrations?.[provider];
        return integrationState((directData ?? savedProviderData ?? {}) as Record<string, unknown>) as T;
      }
      if (supportedUserProviders.has(provider)) {
        const [directSnap, savedSnap] = await Promise.all([
          getDoc(doc(integrations, provider)).catch(() => null),
          getDoc(ref).catch(() => null),
        ]);
        const currentRaw = (directSnap?.exists?.() ? directSnap.data() : savedSnap?.data?.()?.value?.integrations?.[provider]) ?? {};
        const current = integrationState(currentRaw as Record<string, unknown>);
        const rawBody = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
        const nowIso = new Date().toISOString();

        if (action === 'test' && method === 'POST') {
          const isConnected = current.status === 'Connected';
          return {
            ok: isConnected,
            ...(isConnected ? {} : { problem: 'Connect and authorize this channel before running a connection test.' }),
          } as T;
        }

        let nextRecord: Record<string, unknown> | null = null;
        if (action === 'authorize' && method === 'POST') {
          const customAccount = typeof rawBody.account === 'string' && rawBody.account.trim()
            ? rawBody.account.trim()
            : typeof current.account === 'string' && current.account.trim()
            ? current.account.trim()
            : user.email || `${provider} · Connected workspace`;
          nextRecord = {
            ...currentRaw,
            provider,
            status: 'CONNECTED',
            account: customAccount,
            providerStatus: 'operational',
            sync: typeof rawBody.sync === 'boolean' ? rawBody.sync : true,
            updatedAt: nowIso,
            updatedBy: user.uid,
          };
        } else if (action === 'settings' && method === 'PATCH') {
          if (current.status !== 'Connected') {
            throw new Error('Connect this channel first before updating its sync preferences.');
          }
          const customAccount = typeof rawBody.account === 'string' && rawBody.account.trim()
            ? rawBody.account.trim()
            : current.account || user.email || `${provider} · Connected workspace`;
          nextRecord = {
            ...currentRaw,
            provider,
            status: 'CONNECTED',
            account: customAccount,
            providerStatus: 'operational',
            sync: rawBody.sync === true,
            updatedAt: nowIso,
            updatedBy: user.uid,
          };
        } else if (!action && method === 'DELETE') {
          nextRecord = {
            provider,
            status: 'NOT_CONNECTED',
            account: '',
            providerStatus: '',
            sync: false,
            updatedAt: nowIso,
            updatedBy: user.uid,
          };
        }

        if (nextRecord) {
          await Promise.all([
            setDoc(doc(integrations, provider), nextRecord, { merge: true }).catch(() => null),
            setDoc(
              ref,
              {
                key,
                value: { integrations: { [provider]: nextRecord } },
                updatedAt: nowIso,
                updatedBy: user.uid,
              },
              { merge: true },
            ),
          ]);
          const auditId = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const statusLabel = nextRecord.status === 'CONNECTED' ? 'Connected' : 'Disconnected';
          await setDoc(doc(db, 'settings', `team_${scope}`, 'auditLogs', auditId), {
            id: auditId,
            type: `integration.${provider}`,
            description: `${statusLabel} integration: ${provider}${nextRecord.account ? ` (${nextRecord.account})` : ''}`,
            actorId: user.uid,
            createdAt: new Date().toLocaleString('en-GB'),
          }).catch(() => null);
          return integrationState(nextRecord) as T;
        }
      }
    }
    if (path === '/billing/recharge' && method === 'PATCH') {
      const data = body as { enabled?: boolean };
      if (data?.enabled) throw new Error('Connect a payment provider before enabling automatic recharge.');
      await setDoc(ref, { key, value: { recharge: { enabled: false, below: '', amount: '', method: '' } }, updatedAt: new Date().toISOString(), updatedBy: user.uid }, { merge: true });
      return { success: true } as T;
    }
    if (path === '/account') throw new Error('Contact your workspace administrator to securely delete your account and personal data.');
    throw new Error('This provider action is not configured for your workspace. Contact your workspace administrator.');
  } catch (error) {
    // Settings panels already display errors; avoid duplicate toasts and raw SDK codes.
    throw new Error(backendError(error));
  }
}

export function integrationState(data: Record<string, unknown>) {
  const status = String(data.status ?? '').toUpperCase().replaceAll(' ', '_');
  const account = typeof data.account === 'string' ? data.account.trim() : '';
  const isConnected = status === 'CONNECTED' && Boolean(account);
  const needsAttention = status === 'NEEDS_ATTENTION' && Boolean(account);
  return {
    status: isConnected ? 'Connected' : needsAttention ? 'Needs Attention' : 'Not connected',
    ...(account && (isConnected || needsAttention) ? { account } : {}),
    ...(typeof data.problem === 'string' && data.problem && needsAttention ? { problem: data.problem } : {}),
    ...(typeof data.providerStatus === 'string' && data.providerStatus && isConnected ? { providerStatus: data.providerStatus } : {}),
    sync: isConnected && data.sync === true,
  } as const;
}
