import { createHash, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { buildActivationLink } from './activation-links.js';
import { agencyLandingWrites } from './agency-workspace.js';
import {
  buildActiveScopedEmailLock,
  claimScopedEmailLock,
  classifyAuthEmailConflictError,
  normalizeAccountEmail,
  releaseScopedEmailLock,
  resolveExistingUserScopeOwnerId,
  scopedEmailLockRef,
} from './email-uniqueness.js';
import {
  addDays,
  CHANNEL_IDS,
  cycleEndFrom,
  DEFAULT_TRIAL,
  newCommunicationWallet,
  planSnapshot,
  PLATFORM,
  TOOL_IDS,
} from './billing-engine.js';
import { sendActivationInvitationEmail } from './invitation-email.js';

const teamRoles = ['SUPER_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_FINANCE'];
const validTabs = ['overview', 'all_admins', 'plans_billing', 'templates', 'usage_revenue', 'meta_wallet', 'team_management', 'system_settings', 'integrations', 'domains', 'payments', 'logs_monitoring', 'support'];
const parseAllowedTabs = value => Array.isArray(value)
  ? [...new Set(value.map(item => String(item).trim()).filter(item => validTabs.includes(item)))]
  : null;
const zones = ['Africa/Cairo', 'UTC', 'Europe/London', 'America/New_York', 'Asia/Dubai'];
const text = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validId = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
const audit = (db, writer, actor, type, fields = {}) => writer.create(db.collection('userManagementAudit').doc(), {
  actorId: actor.uid, type, createdAt: FieldValue.serverTimestamp(), ...fields,
});

export function isSuspended(profile) {
  return ['deactivated', 'inactive', 'suspended', 'deleted'].includes(String(profile?.status).toLowerCase());
}

export async function superAdminRequest(request, { actor, db, auth, appOrigin = process.env.APP_ORIGIN || 'https://app.upklick.net', sendInviteEmail = sendActivationInvitationEmail }) {
  const user = await actor(request);
  const role = user.role?.toUpperCase();
  const active = ['active', 'activated'].includes(String(user.status ?? 'Active').toLowerCase());
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const userTabs = Array.isArray(user.allowedTabs) ? user.allowedTabs : [];
  const hasTab = tab => isSuperAdmin || (teamRoles.includes(role) && userTabs.includes(tab));
  if (!active || (!isSuperAdmin && !teamRoles.includes(role))) {
    throw new HttpsError('permission-denied', 'Superadmin access is required.');
  }
  const input = request.data ?? {};
  switch (input.operation) {
    case 'createAdmin':
      if (!hasTab('all_admins')) throw new HttpsError('permission-denied', 'Superadmin access is required.');
      return provisionAccount(db, auth, user, input, 'ADMIN', appOrigin, sendInviteEmail);
    case 'createMember':
      if (!hasTab('team_management')) throw new HttpsError('permission-denied', 'Superadmin access is required.');
      if (!teamRoles.includes(input.role)) throw new HttpsError('invalid-argument', 'Choose a team role.');
      return provisionAccount(db, auth, user, input, input.role, appOrigin, sendInviteEmail);
    case 'editAdmin':
    case 'setStatus':
    case 'deleteAdmin':
      if (!hasTab('all_admins') && !hasTab('team_management')) throw new HttpsError('permission-denied', 'Superadmin access is required.');
      return changeAccount(db, auth, user, input);
    case 'saveSettings':
      if (!hasTab('system_settings')) throw new HttpsError('permission-denied', 'Superadmin access is required.');
      return saveSettings(db, user, input);
    default: throw new HttpsError('invalid-argument', 'Unknown platform operation.');
  }
}

async function provisionAccount(db, auth, user, input, role, appOrigin = 'https://app.upklick.net', sendInviteEmail = sendActivationInvitationEmail) {
  const name = text(input.name, 80), email = text(input.email, 160).toLowerCase();
  const { password, requestId } = input;
  const hasPassword = typeof password === 'string' && password.length > 0;
  const inviteMode = role === 'ADMIN' && !hasPassword;
  if (!name || !isEmail(email) || !validId(requestId)) {
    throw new HttpsError('invalid-argument', 'Enter a valid name and email address.');
  }
  if (!inviteMode && (!hasPassword || password.length < 8 || password.length > 128)) {
    throw new HttpsError('invalid-argument', 'Enter a name, valid email and a password between 8 and 128 characters.');
  }
  const allowedTabs = role !== 'ADMIN' && input.allowedTabs !== undefined ? parseAllowedTabs(input.allowedTabs) : null;
  if (role !== 'ADMIN' && input.allowedTabs !== undefined && (!allowedTabs || !allowedTabs.length)) {
    throw new HttpsError('invalid-argument', 'Select at least one permitted sidebar tab.');
  }
  const id = createHash('sha256').update(`${user.uid}:${requestId}`).digest('hex');
  const ref = db.doc(`users/${id}`);
  return withAccountLock(db, id, async () => {
    const existing = (await ref.get()).data();
    if (existing && (existing.createdBy !== user.uid || existing.role !== role || existing.email !== email || existing.name !== name || isSuspended(existing))) {
      throw new HttpsError('already-exists', 'This account request was already used.');
    }
    const tenantId = role === 'ADMIN' ? `workspace-${id}` : 'platform';
    const agencyId = role === 'ADMIN' ? `agency-${id}` : '';
    const workspaceName = `${name}'s workspace`;
    const initialStatus = inviteMode ? 'Pending' : 'Active';
    if (!existing) {
      const scopeOwnerId = PLATFORM;
      const emailClaim = await claimScopedEmailLock(db, auth, {
        scopeOwnerId,
        email,
        uid: id,
        role,
        excludeUid: id,
      });
      let lockFinalized = false;
      try {
        await createDisabledIdentity(db, auth, {
          uid: id,
          email,
          displayName: name,
          ...(hasPassword ? { password } : {}),
        }, scopeOwnerId);
        await auth.setCustomUserClaims(id, { role, ...(role === 'ADMIN' ? { tenantId } : {}), ...(allowedTabs ? { allowedTabs } : {}) });
        if (agencyId) {
          await createDisabledIdentity(db, auth, { uid: agencyId, displayName: name }, id);
          await auth.setCustomUserClaims(agencyId, { role: 'USER', tenantId: `workspace-${agencyId}`, accountType: 'agency' });
        }
        const now = new Date().toISOString();
        const trialSnap = agencyId ? await db.doc(`billingPlans/${PLATFORM}__trial`).get() : null;
        const configuredTrial = trialSnap?.exists ? trialSnap.data() : null;
        const activeTrial = configuredTrial && configuredTrial.status === 'active' && configuredTrial.enabled !== false
          ? (() => {
              const durationDays = Math.max(1, Math.min(365, Math.trunc(Number(configuredTrial.durationDays) || DEFAULT_TRIAL.admin.days)));
              const aiCredits = Math.max(0, Math.trunc(Number(configuredTrial.aiCredits ?? configuredTrial.credits ?? DEFAULT_TRIAL.admin.credits)));
              const emailCredits = Math.max(0, Math.trunc(Number(configuredTrial.emailCredits ?? 0)));
              const rawChannels = Array.isArray(configuredTrial.channels)
                ? configuredTrial.channels.filter(ch => CHANNEL_IDS.includes(ch))
                : [];
              const channels = rawChannels.length > 0 && aiCredits > 0 && !rawChannels.includes('ai')
                ? ['ai', ...rawChannels]
                : rawChannels;
              return {
                ...configuredTrial,
                id: configuredTrial.id || `${PLATFORM}__trial`,
                kind: 'trial',
                billingType: 'fixed',
                durationDays,
                price: 0,
                currency: configuredTrial.currency || 'USD',
                credits: aiCredits,
                aiCredits,
                emailCredits,
                tools: Array.isArray(configuredTrial.tools) && configuredTrial.tools.length ? configuredTrial.tools : [...TOOL_IDS],
                channels,
                limits: configuredTrial.limits || { seats: 1, clients: 3 },
                name: configuredTrial.name?.en ? configuredTrial.name : { en: 'Free trial', ar: 'تجربة مجانية' },
              };
            })()
          : null;
        const batch = db.batch();
        const base = {
          name,
          status: initialStatus,
          created: now,
          createdAt: now,
          ...(inviteMode ? {} : { activatedAt: now }),
          createdBy: user.uid,
        };
        batch.create(ref, {
          ...base,
          id,
          email,
          normalizedEmail: email,
          scopeOwnerId,
          role,
          tenantId,
          ...(agencyId
            ? { defaultAgencyUserId: agencyId, supportParentId: user.uid, applyFreePlan: Boolean(activeTrial) }
            : { platformTeamOwnerId: user.uid, ...(allowedTabs ? { allowedTabs } : {}) }),
        });
        if (emailClaim.lockRef) {
          batch.set(emailClaim.lockRef, buildActiveScopedEmailLock(emailClaim, id, { role }));
        }
      if (agencyId) {
        const agencyTenantId = `workspace-${agencyId}`;
        const tenantName = `${name}'s Agency workspace`;
        batch.create(db.doc(`users/${agencyId}`), {
          name,
          status: 'Active',
          created: now,
          createdAt: now,
          activatedAt: now,
          createdBy: id,
          id: agencyId,
          contactEmail: email,
          role: 'USER',
          tenantId: agencyTenantId,
          tenantName,
          accountType: 'agency',
          defaultAgencyFor: id,
          supportParentId: id,
          billingOwnerId: id,
        });
        const root = db.doc(`tenants/${agencyTenantId}`);
        createWorkspace(batch, db.doc(`tenants/${tenantId}`), id, name, email, workspaceName, { createdAt: now, created: now }, initialStatus);
        createWorkspace(batch, root, agencyId, name, email, tenantName, { accountType: 'agency', billingOwnerId: id, agencyLandingSeeded: true, createdAt: now, created: now }, 'Active');
        if (activeTrial) {
          const periodEnd = addDays(now, activeTrial.durationDays);
          const cycleEnd = cycleEndFrom(now, periodEnd);
          batch.create(db.doc(`billingWallets/${id}`), {
            id,
            ownerId: id,
            role,
            providerId: PLATFORM,
            balance: activeTrial.aiCredits,
            aiCredits: activeTrial.aiCredits,
            emailCredits: activeTrial.emailCredits,
            lifetimeGranted: activeTrial.aiCredits,
            lifetimeConsumed: 0,
            createdAt: now,
            updatedAt: now,
          });
          batch.create(db.doc(`billingSubscriptions/${id}`), {
            id,
            subscriberId: id,
            subscriberRole: role,
            subscriberName: name,
            subscriberEmail: email,
            providerId: PLATFORM,
            planId: activeTrial.id,
            plan: planSnapshot(activeTrial),
            status: 'trialing',
            startedAt: now,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            creditCycleStart: now,
            creditCycleEnd: cycleEnd,
            trialUsedAt: now,
            specialCaseFlow: 'super_admin_trial',
            autoRenew: false,
            extraSeats: 0,
            extraTools: [],
            renewals: 0,
            creditBlocked: false,
            createdAt: now,
          });
          if (activeTrial.aiCredits > 0 || activeTrial.emailCredits > 0) {
            const ledgerRef = db.collection('billingLedger').doc();
            batch.create(ledgerRef, {
              id: ledgerRef.id,
              walletId: id,
              providerId: PLATFORM,
              type: 'grant',
              bucket: 'ai',
              amount: activeTrial.aiCredits,
              balanceAfter: activeTrial.aiCredits,
              emailAmount: activeTrial.emailCredits,
              emailBalanceAfter: activeTrial.emailCredits,
              description: `Free trial credits · ${activeTrial.name.en}`,
              refType: 'trial',
              refId: activeTrial.id,
              actorId: user.uid,
              createdAt: now,
            });
          }
        } else {
          batch.create(db.doc(`billingWallets/${id}`), { id, ownerId: id, role, providerId: PLATFORM, balance: 0, createdAt: now, updatedAt: now });
        }
        batch.create(db.doc(`communicationWallets/${id}`), newCommunicationWallet(id, role, PLATFORM, now));
        for (const [asset, value] of agencyLandingWrites(root, id, now, input.language)) batch.create(asset, value);
      }
        audit(db, batch, user, agencyId ? 'admin.created' : 'team.created', { userId: id, role, ...(agencyId ? { agencyUserId: agencyId } : {}) });
        await batch.commit();
        lockFinalized = true;
      } catch (error) {
        if (!lockFinalized) {
          await releaseScopedEmailLock(db, emailClaim);
        }
        throw error;
      }
    }
    if (agencyId) await auth.updateUser(agencyId, { disabled: false });
    await auth.updateUser(id, { disabled: false });

    if (inviteMode) {
      let link = '';
      try {
        if (typeof auth.generatePasswordResetLink === 'function') {
          link = buildActivationLink(await auth.generatePasswordResetLink(email), appOrigin);
        }
      } catch {
        const cleanOrigin = String(appOrigin || 'https://app.upklick.net').replace(/\/+$/, '');
        link = `${cleanOrigin}/auth/reset-password?email=${encodeURIComponent(email)}&mode=activation&id=${encodeURIComponent(id)}`;
      }
      if (!link) {
        const cleanOrigin = String(appOrigin || 'https://app.upklick.net').replace(/\/+$/, '');
        link = `${cleanOrigin}/auth/reset-password?email=${encodeURIComponent(email)}&mode=activation&id=${encodeURIComponent(id)}`;
      }
      const delivery = await sendInviteEmail({
        db,
        userId: id,
        to: email,
        name,
        link,
        inviterName: user.name || user.email || 'UpKlick',
        workspaceName,
      });
      return {
        id,
        link,
        status: 'Pending',
        emailSent: Boolean(delivery?.sent),
        ...(delivery?.sent ? {} : { emailError: delivery?.error || 'The activation email could not be sent.' }),
      };
    }

    return { id };
  });
}

async function createDisabledIdentity(db, auth, values, scopeOwnerId = PLATFORM) {
  try { await auth.createUser({ ...values, disabled: true }); }
  catch (error) {
    if (['auth/uid-already-exists', 'auth/email-already-exists'].includes(error.code)) {
      const existing = await auth.getUser(values.uid).catch(e => { if (e.code !== 'auth/user-not-found') throw e; });
      if (existing?.disabled && existing.email === values.email) {
        await auth.updateUser(values.uid, values);
        return;
      }
      throw await classifyAuthEmailConflictError(db, error, {
        scopeOwnerId,
        email: values.email || '',
        excludeUid: values.uid || '',
      });
    }
    throw error;
  }
}

function createWorkspace(batch, root, uid, name, email, workspaceName, extra = {}, memberStatus = 'Active') {
  const isActive = memberStatus === 'Active';
  batch.create(root, { name: workspaceName, ownerId: uid, ...extra });
  batch.create(root.collection('members').doc(uid), { name, email, role: 'Owner', status: memberStatus, active: isActive, permissions: ['*'] });
}

async function withAccountLock(db, id, action) {
  const ref = db.doc(`platformAccountLocks/${id}`), token = randomUUID();
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.expiresAt > Date.now()) throw new HttpsError('aborted', 'Another account update is in progress. Try again shortly.');
    tx.set(ref, { token, expiresAt: Date.now() + 120000 });
  });
  try { return await action(); }
  finally {
    await db.runTransaction(async tx => { if ((await tx.get(ref)).data()?.token === token) tx.delete(ref); })
      .catch(error => console.error('Platform account lock release failed', error.code));
  }
}

async function changeAccount(db, auth, user, input) {
  const { id, operation } = input;
  if (!validId(id) || id === user.uid) throw new HttpsError('invalid-argument', 'Choose a different account.');
  return withAccountLock(db, id, async () => {
    const ref = db.doc(`users/${id}`), target = (await ref.get()).data();
    const admin = ['ADMIN', 'OWNER', 'PLATFORM_ADMIN'].includes(target?.role?.toUpperCase());
    const teamMember = teamRoles.includes(target?.role);
    const limitedTeamMember = ['PLATFORM_SUPPORT', 'PLATFORM_FINANCE'].includes(target?.role);
    if (!target || (!admin && !((operation === 'setStatus' || operation === 'deleteAdmin') && limitedTeamMember) && !(operation === 'editAdmin' && teamMember))) throw new HttpsError('permission-denied', 'This account cannot be managed here.');
    if (target.deletedAt && operation !== 'deleteAdmin') throw new HttpsError('failed-precondition', 'This account was deleted.');
    const linkedId = target.defaultAgencyUserId;
    const linkedRef = validId(linkedId) ? db.doc(`users/${linkedId}`) : null;
    const linked = linkedRef ? (await linkedRef.get()).data() : null;
    const accounts = [[ref, target], ...(linked?.defaultAgencyFor === id ? [[linkedRef, linked]] : [])];
    const batch = db.batch();
    if (operation === 'editAdmin') {
      const name = text(input.name, 80), email = text(input.email, 160).toLowerCase();
      if (!name || !isEmail(email)) throw new HttpsError('invalid-argument', 'Enter a name and valid email.');
      const nextRole = teamMember && input.role ? (teamRoles.includes(input.role) ? input.role : null) : target.role;
      if (!nextRole) throw new HttpsError('invalid-argument', 'Choose a team role.');
      const allowedTabs = teamMember && input.allowedTabs !== undefined ? parseAllowedTabs(input.allowedTabs) : undefined;
      if (allowedTabs !== undefined && (!allowedTabs || !allowedTabs.length)) {
        throw new HttpsError('invalid-argument', 'Select at least one permitted sidebar tab.');
      }
      const previousEmail = normalizeAccountEmail(target.email);
      const emailChanged = email !== previousEmail;
      const scopeOwnerId = resolveExistingUserScopeOwnerId(target);
      let emailClaim = null;
      let oldLockRef = null;
      let oldLockOwnedByTarget = false;
      if (emailChanged) {
        emailClaim = await claimScopedEmailLock(db, auth, {
          scopeOwnerId,
          email,
          uid: id,
          role: nextRole,
          excludeUid: id,
        });
        if (previousEmail) {
          oldLockRef = scopedEmailLockRef(db, scopeOwnerId, previousEmail);
          if (oldLockRef) {
            const oldLockSnap = await oldLockRef.get().catch(() => null);
            const oldLockUid = String(oldLockSnap?.data()?.uid || '').trim();
            oldLockOwnedByTarget = Boolean(oldLockSnap?.exists && (!oldLockUid || oldLockUid === id));
          }
        }
      }
      try {
        await auth.updateUser(id, { displayName: name, ...(emailChanged ? { email, emailVerified: false } : {}) });
      } catch (error) {
        if (emailClaim) await releaseScopedEmailLock(db, emailClaim);
        if (error.code === 'auth/email-already-exists') {
          throw await classifyAuthEmailConflictError(db, error, { scopeOwnerId, email, excludeUid: id });
        }
        throw error;
      }
      try {
        if (teamMember && (nextRole !== target.role || allowedTabs !== undefined)) {
          const finalTabs = allowedTabs ?? target.allowedTabs;
          await auth.setCustomUserClaims(id, { role: nextRole, ...(Array.isArray(finalTabs) ? { allowedTabs: finalTabs } : {}) });
        }
        batch.update(ref, {
          name,
          email,
          normalizedEmail: email,
          scopeOwnerId,
          ...(teamMember && nextRole ? { role: nextRole } : {}),
          ...(allowedTabs ? { allowedTabs } : {}),
        });
        if (accounts.length > 1) batch.update(linkedRef, { name, contactEmail: email });
        if (emailClaim?.lockRef) {
          batch.set(emailClaim.lockRef, buildActiveScopedEmailLock(emailClaim, id, { role: nextRole }));
        }
        if (oldLockOwnedByTarget && oldLockRef) {
          batch.delete(oldLockRef);
        }
        audit(db, batch, user, 'admin.edited', { userId: id });
        await batch.commit();
        return { id };
      } catch (error) {
        if (emailClaim) await releaseScopedEmailLock(db, emailClaim);
        if (emailChanged && previousEmail) {
          await auth.updateUser(id, { email: previousEmail }).catch(() => null);
        }
        throw error;
      }
    } else {
      const deleting = operation === 'deleteAdmin';
      if (!deleting && typeof input.active !== 'boolean') throw new HttpsError('invalid-argument', 'Choose an account status.');
      const active = !deleting && input.active;
      if (target.deletedAt) return { id };
      const status = active ? 'Active' : 'Deactivated';
      // Deny access with the profile and membership before disabling credentials.
      for (const [accountRef, account] of accounts) {
        batch.update(accountRef, { status });
        if (validId(account.tenantId) && account.tenantId !== 'platform') {
          const member = db.doc(`tenants/${account.tenantId}/members/${accountRef.id}`);
          if ((await member.get()).exists) batch.update(member, { status, active });
        }
      }
      if (active) {
        for (const [accountRef] of [...accounts].reverse()) await auth.updateUser(accountRef.id, { disabled: false });
      } else {
        await batch.commit();
        for (const [accountRef] of accounts) {
          try {
            if (deleting) await auth.deleteUser(accountRef.id);
            else { await auth.updateUser(accountRef.id, { disabled: true }); await auth.revokeRefreshTokens(accountRef.id); }
          } catch (error) { if (!deleting || error.code !== 'auth/user-not-found') throw error; }
        }
        const targetEmail = normalizeAccountEmail(target.email);
        const targetScopeOwnerId = resolveExistingUserScopeOwnerId(target);
        const targetLockRef = deleting && targetEmail ? scopedEmailLockRef(db, targetScopeOwnerId, targetEmail) : null;
        await db.runTransaction(async tx => {
          const subscription = deleting ? db.doc(`billingSubscriptions/${id}`) : null;
          const previous = subscription ? (await tx.get(subscription)).data() : null;
          const lockSnap = targetLockRef ? await tx.get(targetLockRef) : null;
          if (deleting) {
            if (['active', 'trialing'].includes(previous?.status)) tx.update(subscription, { status: 'cancelled', updatedAt: new Date().toISOString() });
            for (const [accountRef, account] of accounts) tx.set(accountRef, { role: account.role, status: 'Deleted', deletedAt: FieldValue.serverTimestamp() });
            if (lockSnap?.exists) {
              const lockUid = String(lockSnap.data()?.uid || '').trim();
              if (!lockUid || lockUid === id) tx.delete(targetLockRef);
            }
          }
          audit(db, tx, user, deleting ? 'admin.deleted' : 'account.suspended', { userId: id, severity: 'Warning' });
        });
        return { id };
      }
    }
    audit(db, batch, user, operation === 'editAdmin' ? 'admin.edited' : 'account.activated', { userId: id });
    await batch.commit();
    return { id };
  });
}

async function saveSettings(db, user, { settings, revision }) {
  const name = text(settings?.name, 60), email = text(settings?.email, 160).toLowerCase();
  const { timezone, trialDays, registrations, maintenance, mfa, alerts } = settings ?? {};
  if (!name || !isEmail(email) || !zones.includes(timezone) || !Number.isInteger(trialDays) || trialDays < 1 || trialDays > 90 ||
      ![registrations, maintenance, mfa, alerts].every(value => typeof value === 'boolean')) {
    throw new HttpsError('invalid-argument', 'Check the platform settings and try again.');
  }
  const ref = db.doc('settings/platformOperations');
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data()?.revision ?? 0;
    if (revision !== current) throw new HttpsError('aborted', 'Settings changed in another session. Discard your draft to load the latest settings.');
    tx.set(ref, { name, email, timezone, trialDays, registrations, maintenance, mfa, alerts, revision: current + 1, updatedBy: user.uid, updatedAt: FieldValue.serverTimestamp() });
    audit(db, tx, user, 'platform.settings_updated');
  });
  return { success: true };
}
