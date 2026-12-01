import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import { primaryAuth, primaryDb } from './firebase';
import { decodeFirestoreValue } from './firestoreCodec';
import { useAdminManagement } from './adminManagement';
import { pushWorkspaceNotification } from './notifications';
import type { AdminSocialChannelId } from '../pages/inbox/ChannelIcons';
import type { LiveRecord, ManagementResource } from '../pages/admin/live-model';
import { dateValue, resourceOf } from '../pages/admin/operations-model';
import { stripLeakedActionJson } from './useGosInbox';
import { safeDate } from '../utils/safeDate';
import type { RootState } from '../store';

export const ADMIN_CONVERSATION_RESOURCES: readonly ManagementResource[] = [
  'conversations',
  'messages',
  'handoffLogs',
  'leads',
  'integrations',
] as const;

export const ADMIN_SOCIAL_CHANNELS: readonly AdminSocialChannelId[] = [
  'messenger',
  'instagram',
  'whatsapp',
  'webchat',
  'telegram',
] as const;

export type AdminTransferStatus = 'transferred' | 'under_review' | 'awaiting_reply' | 'closed';

export type AdminEventKind = 'takeover' | 'handoff' | 'manual_transfer';

export type EvaluationVerdict = 'excellent' | 'good' | 'needs_improvement' | 'critical';

export interface ConversationEvaluationCriteria {
  responseSpeed: number;
  communicationTone: number;
  accuracyResolution: number;
  followUpConversion: number;
}

export interface ConversationEvaluationReport {
  id: string;
  tenantId: string;
  workspaceName: string;
  targetUserId?: string;
  targetUserName?: string;
  targetUserEmail?: string;
  assignedAgentId?: string;
  assignedAgentName?: string;
  conversationId: string;
  leadId?: string;
  customerName: string;
  channel: AdminSocialChannelId;
  overallRating: number;
  criteria: ConversationEvaluationCriteria;
  verdict: EvaluationVerdict;
  title: string;
  executiveSummary: string;
  strengths: string;
  improvements: string;
  recommendations: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  acknowledgedBy: string[];
  acknowledgedAt?: string;
}

export interface AdminConversationMessage {
  id: string;
  sender: 'customer' | 'ai' | 'agent' | 'system';
  text: string;
  timestampIso: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed';
  actorLabel?: string;
  eventKind?: 'takeover' | 'handoff' | 'assigned' | 'created';
}

export interface AdminTakeoverEvent {
  id: string;
  kind: AdminEventKind;
  timestampIso: string;
  actorName: string;
  reason: string;
}

export interface AdminTransferReviewMeta {
  id: string;
  tenantId: string;
  conversationId: string;
  transferStatus?: AdminTransferStatus;
  assignedAgentId?: string;
  assignedAgentName?: string;
  reviewNotes?: string;
  latestRating?: number;
  latestVerdict?: EvaluationVerdict;
  lastEvaluatedAt?: string;
  updatedAt: string;
  updatedByUid?: string;
  updatedByName?: string;
}

export interface AdminAssigneeOption {
  id: string;
  name: string;
  role: string;
  email?: string;
  workspaceId?: string;
  isTeamGroup?: boolean;
}

export interface AdminConversationThread {
  key: string; // `${workspaceId}::${conversationId}`
  conversationId: string;
  workspaceId: string;
  workspaceName: string;
  workspaceOwnerUid: string;
  workspaceOwnerName: string;
  workspaceOwnerEmail: string;
  leadId?: string;
  unifiedAssignmentKey?: string;
  customerName: string;
  initials: string;
  avatar?: string;
  channel: AdminSocialChannelId;
  preview: string;
  updatedAt: string;
  createdAt: string;
  unread: number;
  stage: string;
  phone: string;
  email: string;
  assigneeId: string;
  assigneeName: string;
  assigneeEmail?: string;
  takenOver: boolean;
  aiAutoReply: boolean;
  hasTakeoverEvent: boolean;
  isTransferCandidate: boolean;
  primaryEventKind: AdminEventKind;
  transferStatus: AdminTransferStatus;
  takeoverEvents: AdminTakeoverEvent[];
  messages: AdminConversationMessage[];
  reports: ConversationEvaluationReport[];
  latestReport?: ConversationEvaluationReport;
  reviewNotes: string;
}

export function normalizeAdminChannel(raw: unknown): AdminSocialChannelId {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'webchat';
  if (s.includes('whatsapp') || s === 'wa' || s.startsWith('wa_')) return 'whatsapp';
  if (s.includes('instagram') || s === 'ig') return 'instagram';
  if (s.includes('messenger') || s.includes('facebook') || s === 'fb') return 'messenger';
  if (s.includes('telegram') || s === 'tg') return 'telegram';
  return 'webchat';
}

export function safeConversationDocKey(id: string): string {
  return String(id || 'conv')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120) || 'conv';
}

export function computeInitials(name: string): string {
  const clean = String(name || 'C').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'C';
}

function isLikelyRawUuidOrHash(val: string): boolean {
  const clean = val.trim();
  if (!clean) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) return true;
  if (/^(wa|conv|lead|msg)_[0-9a-f]{12,}$/i.test(clean)) return true;
  return false;
}

function normalizePhoneTail(phone: unknown): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-10) : '';
}

function normalizeEmailClean(email: unknown): string {
  const clean = String(email || '').trim().toLowerCase();
  return clean.includes('@') ? clean : '';
}

function mapRawTransferStatus(
  rawStatus: unknown,
  explicitReview: AdminTransferReviewMeta | undefined,
  takenOver: boolean,
  hasAssignee: boolean,
): AdminTransferStatus {
  if (explicitReview?.transferStatus) return explicitReview.transferStatus;
  const s = String(rawStatus || '').trim().toLowerCase();
  if (/^(closed|resolved|completed|won|archived)$/i.test(s)) return 'closed';
  if (/^(pending|review|under_review|needs_review|queued)$/i.test(s)) return 'under_review';
  if (/^(waiting|awaiting|awaiting_reply|unanswered)$/i.test(s)) return 'awaiting_reply';
  if (takenOver || hasAssignee || /^(handoff|human handoff|human_takeover|transferred)$/i.test(s)) {
    return 'transferred';
  }
  return 'under_review';
}

interface TenantRealtimeBundle {
  assignments: Record<string, any>[];
  mirroredConversations: Record<string, any>[];
  reports: ConversationEvaluationReport[];
  reviews: Record<string, AdminTransferReviewMeta>;
  teamMembers: AdminAssigneeOption[];
  workspaceStateConversations: Record<string, any>[];
  notifications: Record<string, any>[];
}

function emptyTenantBundle(): TenantRealtimeBundle {
  return {
    assignments: [],
    mirroredConversations: [],
    reports: [],
    reviews: {},
    teamMembers: [],
    workspaceStateConversations: [],
    notifications: [],
  };
}

export function useAdminConversationsData(reload = 0) {
  const { user, role } = useSelector((s: RootState) => s.auth);
  const management = useAdminManagement(ADMIN_CONVERSATION_RESOURCES, false, false, reload);
  const [bundlesByTenant, setBundlesByTenant] = useState<Record<string, TenantRealtimeBundle>>({});

  const tenantIdsKey = useMemo(
    () => Object.keys(management.tenants).sort().join(','),
    [management.tenants],
  );

  useEffect(() => {
    const tenantIds = tenantIdsKey ? tenantIdsKey.split(',').filter(Boolean) : [];
    if (!tenantIds.length || !primaryAuth.currentUser) {
      setBundlesByTenant({});
      return;
    }

    let active = true;
    const unsubs: (() => void)[] = [];
    const localMap = new Map<string, TenantRealtimeBundle>();
    let frameTimer: ReturnType<typeof setTimeout> | undefined;

    const getBundle = (tid: string): TenantRealtimeBundle => {
      let b = localMap.get(tid);
      if (!b) {
        b = emptyTenantBundle();
        localMap.set(tid, b);
      }
      return b;
    };

    const flush = () => {
      if (frameTimer !== undefined) return;
      frameTimer = setTimeout(() => {
        frameTimer = undefined;
        if (!active) return;
        const next: Record<string, TenantRealtimeBundle> = {};
        for (const [k, v] of localMap.entries()) {
          next[k] = { ...v };
        }
        setBundlesByTenant(next);
      }, 24);
    };

    for (const tid of tenantIds) {
      getBundle(tid);

      // 1. Unified support routing assignments (rich customerName, channel, takenOver, assignee)
      unsubs.push(
        onSnapshot(
          collection(primaryDb, 'settings', `supportRouting_${tid}`, 'assignments'),
          snap => {
            if (!active) return;
            getBundle(tid).assignments = snap.docs.map(d => ({ ...d.data(), id: d.id }));
            flush();
          },
          () => {
            /* optional collection */
          },
        ),
      );

      // 2. Live mirrored Inbox conversations + messages
      unsubs.push(
        onSnapshot(
          collection(primaryDb, 'settings', `inboxMirror_${tid}`, 'conversations'),
          snap => {
            if (!active) return;
            getBundle(tid).mirroredConversations = snap.docs.map(d => ({
              ...decodeFirestoreValue(d.data()),
              _docId: d.id,
            }));
            flush();
          },
          () => {
            /* optional collection */
          },
        ),
      );

      // 3. Admin Conversation Evaluation Reports sent to this workspace
      unsubs.push(
        onSnapshot(
          collection(primaryDb, 'settings', `conversationReports_${tid}`, 'items'),
          snap => {
            if (!active) return;
            const list: ConversationEvaluationReport[] = [];
            for (const docSnap of snap.docs) {
              const raw = docSnap.data() as Partial<ConversationEvaluationReport>;
              if (!raw || !raw.conversationId) continue;
              list.push({
                id: raw.id || docSnap.id,
                tenantId: raw.tenantId || tid,
                workspaceName: String(raw.workspaceName || management.tenants[tid]?.name || tid),
                targetUserId: raw.targetUserId,
                targetUserName: raw.targetUserName,
                targetUserEmail: raw.targetUserEmail,
                assignedAgentId: raw.assignedAgentId,
                assignedAgentName: raw.assignedAgentName,
                conversationId: String(raw.conversationId),
                leadId: raw.leadId,
                customerName: String(raw.customerName || 'Lead'),
                channel: normalizeAdminChannel(raw.channel),
                overallRating: Math.min(5, Math.max(1, Number(raw.overallRating || 5))),
                criteria: {
                  responseSpeed: Math.min(5, Math.max(1, Number(raw.criteria?.responseSpeed || 5))),
                  communicationTone: Math.min(5, Math.max(1, Number(raw.criteria?.communicationTone || 5))),
                  accuracyResolution: Math.min(5, Math.max(1, Number(raw.criteria?.accuracyResolution || 5))),
                  followUpConversion: Math.min(5, Math.max(1, Number(raw.criteria?.followUpConversion || 5))),
                },
                verdict:
                  raw.verdict === 'excellent' ||
                  raw.verdict === 'good' ||
                  raw.verdict === 'needs_improvement' ||
                  raw.verdict === 'critical'
                    ? raw.verdict
                    : 'good',
                title: String(raw.title || ''),
                executiveSummary: String(raw.executiveSummary || ''),
                strengths: String(raw.strengths || ''),
                improvements: String(raw.improvements || ''),
                recommendations: String(raw.recommendations || ''),
                createdByUid: String(raw.createdByUid || ''),
                createdByName: String(raw.createdByName || 'Admin'),
                createdAt: String(raw.createdAt || new Date().toISOString()),
                acknowledgedBy: Array.isArray(raw.acknowledgedBy) ? raw.acknowledgedBy : [],
                acknowledgedAt: raw.acknowledgedAt,
              });
            }
            list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            getBundle(tid).reports = list;
            flush();
          },
          () => {
            /* optional collection */
          },
        ),
      );

      // 4. Admin Transfer Review metadata (status updates, review notes, assignee overrides)
      unsubs.push(
        onSnapshot(
          collection(primaryDb, 'settings', `adminTransferReviews_${tid}`, 'items'),
          snap => {
            if (!active) return;
            const map: Record<string, AdminTransferReviewMeta> = {};
            for (const docSnap of snap.docs) {
              const raw = docSnap.data() as Partial<AdminTransferReviewMeta>;
              if (!raw) continue;
              const convId = String(raw.conversationId || docSnap.id);
              map[convId] = {
                id: docSnap.id,
                tenantId: tid,
                conversationId: convId,
                transferStatus: raw.transferStatus,
                assignedAgentId: raw.assignedAgentId,
                assignedAgentName: raw.assignedAgentName,
                reviewNotes: raw.reviewNotes,
                latestRating: raw.latestRating,
                latestVerdict: raw.latestVerdict,
                lastEvaluatedAt: raw.lastEvaluatedAt,
                updatedAt: String(raw.updatedAt || new Date().toISOString()),
                updatedByUid: raw.updatedByUid,
                updatedByName: raw.updatedByName,
              };
              map[docSnap.id] = map[convId];
            }
            getBundle(tid).reviews = map;
            flush();
          },
          () => {
            /* optional collection */
          },
        ),
      );

      // 5. Workspace support team members
      unsubs.push(
        onSnapshot(
          collection(primaryDb, 'settings', `team_${tid}`, 'members'),
          snap => {
            if (!active) return;
            const members: AdminAssigneeOption[] = [];
            for (const docSnap of snap.docs) {
              const d = docSnap.data();
              if (!d || d.deleted || d.active === false) continue;
              const name = String(d.name || d.email || '').trim();
              if (!name) continue;
              members.push({
                id: String(d.authUid || docSnap.id),
                name,
                role: String(d.role || 'Support'),
                email: d.email ? String(d.email) : undefined,
                workspaceId: tid,
              });
            }
            getBundle(tid).teamMembers = members;
            flush();
          },
          () => {
            /* optional collection */
          },
        ),
      );

      // 6. Workspace notifications (captures handoff/assignment titles & details)
      unsubs.push(
        onSnapshot(
          collection(primaryDb, 'settings', `notifications_${tid}`, 'items'),
          snap => {
            if (!active) return;
            getBundle(tid).notifications = snap.docs.map(d => ({ ...d.data(), id: d.id }));
            flush();
          },
          () => {
            /* optional collection */
          },
        ),
      );

      // 7. Optional workspaceState fallback for `gos.inbox.conversations.v1`
      unsubs.push(
        onSnapshot(
          doc(primaryDb, 'tenants', tid, 'workspaceState', 'gos.inbox.conversations.v1'),
          snap => {
            if (!active) return;
            if (!snap.exists()) {
              getBundle(tid).workspaceStateConversations = [];
            } else {
              const decoded = decodeFirestoreValue(snap.data()) as { value?: unknown };
              getBundle(tid).workspaceStateConversations = Array.isArray(decoded?.value)
                ? (decoded.value as Record<string, any>[])
                : [];
            }
            flush();
          },
          () => {
            /* optional doc */
          },
        ),
      );
    }

    return () => {
      active = false;
      clearTimeout(frameTimer);
      unsubs.forEach(fn => fn());
    };
  }, [tenantIdsKey, reload]);

  const computed = useMemo(() => {
    const byTenantAndResource = new Map<string, LiveRecord[]>();
    for (const rec of management.records) {
      const res = resourceOf(rec);
      const key = `${rec.workspaceId}::${res}`;
      const list = byTenantAndResource.get(key) ?? [];
      list.push(rec);
      byTenantAndResource.set(key, list);
    }

    const getRecords = (tid: string, res: ManagementResource): LiveRecord[] =>
      byTenantAndResource.get(`${tid}::${res}`) ?? [];

    const threads: AdminConversationThread[] = [];
    const workspaceList: { id: string; name: string }[] = [];
    const assigneeDirectory = new Map<string, AdminAssigneeOption>();

    const allTenantIds = Object.keys(management.tenants);
    for (const tid of allTenantIds) {
      const tenantDoc = management.tenants[tid] ?? {};
      const ownerEntry = Object.entries(management.users).find(
        ([uidKey, u]) =>
          u.tenantId === tid ||
          `workspace-${uidKey}` === tid ||
          `workspace-${u.id}` === tid ||
          uidKey === tid ||
          u.id === tid,
      );
      const ownerUser = ownerEntry?.[1];
      const workspaceOwnerUid = String(
        ownerEntry?.[0] ||
          ownerUser?.id ||
          tenantDoc.ownerUid ||
          tenantDoc.ownerId ||
          (tid.startsWith('workspace-') ? tid.slice('workspace-'.length) : ''),
      );
      const workspaceOwnerName = String(
        ownerUser?.name || tenantDoc.ownerName || tenantDoc.name || '',
      ).trim();
      const workspaceOwnerEmail = String(
        ownerUser?.email || ownerUser?.contactEmail || tenantDoc.ownerEmail || '',
      )
        .trim()
        .toLowerCase();
      const workspaceName = String(
        tenantDoc.name ||
          ownerUser?.tenantName ||
          (ownerUser?.name ? `${ownerUser.name}'s workspace` : tid),
      );
      workspaceList.push({ id: tid, name: workspaceName });

      const bundle = bundlesByTenant[tid] ?? emptyTenantBundle();
      for (const m of bundle.teamMembers) {
        assigneeDirectory.set(`${tid}:${m.id}`, m);
      }
      if (ownerUser?.name) {
        assigneeDirectory.set(`${tid}:${ownerUser.id || 'owner'}`, {
          id: String(ownerUser.id || 'owner'),
          name: String(ownerUser.name),
          role: 'Owner',
          email: ownerUser.email ? String(ownerUser.email) : undefined,
          workspaceId: tid,
        });
      }

      const convDocs = getRecords(tid, 'conversations');
      const msgDocs = getRecords(tid, 'messages');
      const handoffDocs = getRecords(tid, 'handoffLogs');
      const leadDocs = getRecords(tid, 'leads');

      // Index leads by id, email, phone
      const leadById = new Map<string, Record<string, any>>();
      const leadByEmail = new Map<string, Record<string, any>>();
      const leadByPhone = new Map<string, Record<string, any>>();
      for (const l of leadDocs) {
        const d: Record<string, any> = { ...l.data, id: l.id };
        leadById.set(l.id, d);
        const em = normalizeEmailClean(d.email);
        if (em) leadByEmail.set(em, d);
        const ph = normalizePhoneTail(d.phone ?? d.whatsapp);
        if (ph) leadByPhone.set(ph, d);
      }

      // Index messages by conversationId
      const msgsByConvId = new Map<string, Record<string, any>[]>();
      for (const m of msgDocs) {
        const cid = String(m.data.conversationId ?? m.data.threadId ?? '');
        if (!cid) continue;
        const arr = msgsByConvId.get(cid) ?? [];
        arr.push({ ...m.data, id: m.id });
        msgsByConvId.set(cid, arr);
      }

      // Index handoffLogs by conversationId
      const handoffsByConvId = new Map<string, Record<string, any>[]>();
      for (const h of handoffDocs) {
        const cid = String(h.data.conversationId ?? h.id);
        const arr = handoffsByConvId.get(cid) ?? [];
        arr.push({ ...h.data, id: h.id });
        handoffsByConvId.set(cid, arr);
      }

      // Index assignments by conversationId and leadId
      const assignByConvId = new Map<string, Record<string, any>>();
      const assignByLeadId = new Map<string, Record<string, any>>();
      for (const a of bundle.assignments) {
        if (Array.isArray(a.conversationIds)) {
          for (const cid of a.conversationIds) {
            if (cid) assignByConvId.set(String(cid), a);
          }
        }
        if (typeof a.unifiedKey === 'string' && a.unifiedKey.startsWith('conv_')) {
          assignByConvId.set(a.unifiedKey.slice(5), a);
        }
        if (a.leadId) assignByLeadId.set(String(a.leadId), a);
      }

      // Index mirrored conversations & workspaceState conversations
      const mirrorByConvId = new Map<string, Record<string, any>>();
      for (const wsConv of bundle.workspaceStateConversations) {
        if (wsConv?.id && !String(wsConv.id).startsWith('demo-')) {
          mirrorByConvId.set(String(wsConv.id), wsConv);
        }
      }
      for (const mConv of bundle.mirroredConversations) {
        const cid = String(mConv.id || mConv._docId || '');
        if (cid && !cid.startsWith('demo-')) {
          mirrorByConvId.set(cid, mConv);
        }
      }

      // Index notifications by conversationId
      const notifsByConvId = new Map<string, Record<string, any>[]>();
      for (const n of bundle.notifications) {
        if (n.conversationId) {
          const cid = String(n.conversationId);
          const arr = notifsByConvId.get(cid) ?? [];
          arr.push(n);
          notifsByConvId.set(cid, arr);
        }
      }

      // Reports by conversationId
      const reportsByConvId = new Map<string, ConversationEvaluationReport[]>();
      for (const rpt of bundle.reports) {
        const arr = reportsByConvId.get(rpt.conversationId) ?? [];
        arr.push(rpt);
        reportsByConvId.set(rpt.conversationId, arr);
      }

      // Collect all distinct conversation IDs in this workspace
      const allConvIds = new Set<string>();
      const convDocById = new Map<string, Record<string, any>>();
      for (const c of convDocs) {
        if (c.id.startsWith('demo-')) continue;
        allConvIds.add(c.id);
        convDocById.set(c.id, { ...c.data, id: c.id });
      }
      for (const cid of mirrorByConvId.keys()) allConvIds.add(cid);
      for (const cid of msgsByConvId.keys()) allConvIds.add(cid);
      for (const cid of handoffsByConvId.keys()) allConvIds.add(cid);
      for (const a of bundle.assignments) {
        if (Array.isArray(a.conversationIds)) {
          for (const cid of a.conversationIds) {
            if (cid && !String(cid).startsWith('crm-') && !String(cid).startsWith('demo-')) {
              allConvIds.add(String(cid));
            }
          }
        }
      }

      for (const convId of allConvIds) {
        const cDoc = convDocById.get(convId) ?? {};
        const mDoc = mirrorByConvId.get(convId) ?? {};
        const directAssign = assignByConvId.get(convId);
        const rawLeadId = String(
          cDoc.leadId ?? mDoc.leadId ?? directAssign?.leadId ?? '',
        ).trim();
        const emailCandidate = normalizeEmailClean(
          cDoc.email ?? mDoc.email ?? directAssign?.customerEmail,
        );
        const phoneCandidate = normalizePhoneTail(
          cDoc.phone ?? mDoc.phone ?? directAssign?.customerPhone,
        );
        const lead =
          (rawLeadId ? leadById.get(rawLeadId) : undefined) ??
          (emailCandidate ? leadByEmail.get(emailCandidate) : undefined) ??
          (phoneCandidate ? leadByPhone.get(phoneCandidate) : undefined);

        const assign = directAssign ?? (lead?.id ? assignByLeadId.get(String(lead.id)) : undefined);
        const convNotifs = notifsByConvId.get(convId) ?? [];
        const handoffList = handoffsByConvId.get(convId) ?? [];
        const safeKey = safeConversationDocKey(convId);
        const reviewMeta = bundle.reviews[convId] ?? bundle.reviews[safeKey];

        // Resolve customer display name cleanly (never show raw UUID when any identity exists)
        const nameCandidates = [
          mDoc.name,
          mDoc.customer_name,
          cDoc.customer_name,
          cDoc.customerName,
          cDoc.name,
          assign?.customerName,
          lead?.name,
          convNotifs[0]?.titleEn?.replace(/^.*:\s*/, ''),
          emailCandidate ? emailCandidate.split('@')[0] : '',
          cDoc.phone ?? mDoc.phone ?? assign?.customerPhone ?? lead?.phone,
        ];
        let customerName = '';
        for (const cand of nameCandidates) {
          const s = String(cand || '').trim();
          if (s && !isLikelyRawUuidOrHash(s) && s.toLowerCase() !== 'lead' && s.toLowerCase() !== 'customer') {
            customerName = s;
            break;
          }
        }
        if (!customerName) {
          const fallbackNamed = String(
            assign?.customerName || mDoc.name || cDoc.name || lead?.name || '',
          ).trim();
          customerName =
            fallbackNamed && !isLikelyRawUuidOrHash(fallbackNamed)
              ? fallbackNamed
              : `Lead #${convId.replace(/^(wa_|conv_)/, '').slice(0, 6).toUpperCase()}`;
        }

        // Resolve channel
        const rawChannel =
          mDoc.channel ||
          cDoc.channel ||
          assign?.channel ||
          handoffList[0]?.channel ||
          lead?.source ||
          (convId.startsWith('wa_') ? 'whatsapp' : 'webchat');
        const channel = normalizeAdminChannel(rawChannel);

        // Resolve assignee
        const assigneeName = String(
          reviewMeta?.assignedAgentName ||
            assign?.assignedAgentName ||
            cDoc.assignedAgentName ||
            cDoc.assignee ||
            mDoc.assignee ||
            (lead?.assignedAgentName && lead.assignedAgentName !== 'Unassigned' ? lead.assignedAgentName : '') ||
            (lead?.owner && lead.owner !== 'Unassigned' ? lead.owner : '') ||
            convNotifs.find(n => n.agentName)?.agentName ||
            '',
        ).trim();
        const assigneeId = String(
          reviewMeta?.assignedAgentId ||
            assign?.assignedTo ||
            cDoc.assignedTo ||
            cDoc.assigneeId ||
            '',
        ).trim();
        const matchedTeamMember = bundle.teamMembers.find(
          m =>
            (assigneeId && m.id === assigneeId) ||
            (assigneeName && m.name.toLowerCase() === assigneeName.toLowerCase()),
        );
        const assigneeEmail = normalizeEmailClean(
          assign?.assignedAgentEmail ?? matchedTeamMember?.email,
        );

        if (assigneeName) {
          const dirKey = `${tid}:${assigneeId || assigneeName}`;
          if (!assigneeDirectory.has(dirKey)) {
            assigneeDirectory.set(dirKey, {
              id: assigneeId || assigneeName,
              name: assigneeName,
              role: String(assign?.assignedAgentRole || 'Support'),
              workspaceId: tid,
            });
          }
        }

        // Resolve takeover / handoff state & events
        const aiState = String(mDoc.aiState ?? cDoc.ai_state ?? cDoc.status ?? '').toLowerCase();
        const takenOver = Boolean(
          cDoc.takenOver ??
            mDoc.takenOver ??
            assign?.takenOver ??
            (aiState === 'human_takeover' || aiState === 'handoff' || handoffList.length > 0),
        );
        const aiAutoReply = !takenOver && (mDoc.aiAutoReply ?? cDoc.aiAutoReply ?? assign?.aiAutoReply ?? true) !== false;

        const takeoverEvents: AdminTakeoverEvent[] = [];
        for (const h of handoffList) {
          const ts = dateValue(h.createdAt ?? h.at ?? h.timestamp) || dateValue(cDoc.handoffTimestamp ?? cDoc.updatedAt) || '';
          const rawReason = String(h.reason || 'Take over conversation');
          const isTakeover = /take\s*over|taken\s*over/i.test(rawReason) || takenOver;
          takeoverEvents.push({
            id: String(h.id),
            kind: isTakeover ? 'takeover' : 'handoff',
            timestampIso: ts,
            actorName: assigneeName || String(h.actorName || h.actorId || workspaceName),
            reason: rawReason,
          });
        }

        if (
          (takenOver || assign?.assignmentReason === 'handoff' || aiState === 'human_takeover') &&
          takeoverEvents.length === 0
        ) {
          const ts =
            dateValue(
              assign?.handoffTimestamp ??
                cDoc.handoffTimestamp ??
                assign?.updatedAt ??
                cDoc.updatedAt ??
                mDoc.time,
            ) || '';
          takeoverEvents.push({
            id: `tk_${convId}`,
            kind:
              aiState === 'human_takeover' || Boolean(cDoc.takenOver ?? mDoc.takenOver ?? assign?.takenOver)
                ? 'takeover'
                : 'handoff',
            timestampIso: ts,
            actorName: assigneeName || workspaceName,
            reason:
              aiState === 'human_takeover' || Boolean(cDoc.takenOver ?? mDoc.takenOver)
                ? 'Take over conversation'
                : 'Conversation routed for human follow-up',
          });
        }

        takeoverEvents.sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));
        const hasTakeoverEvent =
          takenOver ||
          aiState === 'human_takeover' ||
          takeoverEvents.some(e => e.kind === 'takeover');

        // Merge chronological messages from all real Firebase sources
        const messageMap = new Map<string, AdminConversationMessage>();

        const pushMsg = (msg: AdminConversationMessage) => {
          if (!msg.text.trim() && !msg.eventKind) return;
          const dedupKey =
            msg.id ||
            `${msg.sender}:${msg.timestampIso.slice(0, 16)}:${msg.text.trim().slice(0, 60)}`;
          if (!messageMap.has(dedupKey)) {
            messageMap.set(dedupKey, msg);
          }
        };

        // From tenants/{tid}/messages
        for (const rawMsg of msgsByConvId.get(convId) ?? []) {
          const text = stripLeakedActionJson(String(rawMsg.text ?? rawMsg.body ?? '')).trim();
          const ts =
            dateValue(rawMsg.createdAt ?? rawMsg.sentAt ?? rawMsg.receivedAt ?? rawMsg.created_at) || '';
          const dir = String(rawMsg.direction ?? '').toLowerCase();
          const actor = String(rawMsg.actor ?? rawMsg.sender ?? rawMsg.role ?? '').toLowerCase();
          const sender: AdminConversationMessage['sender'] =
            dir === 'inbound' || actor === 'customer' || actor === 'user' || actor === 'lead'
              ? 'customer'
              : actor === 'agent' || actor === 'owner' || actor === 'staff'
                ? 'agent'
                : 'ai';
          const stRaw = String(rawMsg.status ?? rawMsg.delivery_status ?? '').toLowerCase();
          pushMsg({
            id: String(rawMsg.id),
            sender,
            text,
            timestampIso: ts,
            status:
              stRaw === 'read'
                ? 'read'
                : stRaw === 'delivered'
                  ? 'delivered'
                  : stRaw === 'failed'
                    ? 'failed'
                    : sender !== 'customer'
                      ? 'delivered'
                      : undefined,
          });
        }

        // From mirrored / embedded messages[]
        const embeddedList = [
          ...(Array.isArray(cDoc.messages) ? cDoc.messages : []),
          ...(Array.isArray(mDoc.messages) ? mDoc.messages : []),
        ];
        for (const rawMsg of embeddedList) {
          if (!rawMsg || typeof rawMsg !== 'object') continue;
          const text = stripLeakedActionJson(String(rawMsg.text ?? rawMsg.body ?? '')).trim();
          const ts = dateValue(rawMsg.time ?? rawMsg.createdAt ?? rawMsg.created_at) || '';
          const rawSender = String(rawMsg.sender ?? rawMsg.role ?? '').toLowerCase();
          if (rawSender === 'note') continue; // Internal workspace notes stay private
          const sender: AdminConversationMessage['sender'] =
            rawSender === 'customer' || rawSender === 'user'
              ? 'customer'
              : rawSender === 'agent'
                ? 'agent'
                : 'ai';
          pushMsg({
            id: String(rawMsg.id || `${convId}_${messageMap.size}`),
            sender,
            text,
            timestampIso: ts,
            status: rawMsg.status === 'failed' ? 'failed' : sender !== 'customer' ? 'read' : undefined,
          });
        }

        // If no granular message docs exist yet, surface the captured lead inquiry / conversation body if present
        if (messageMap.size === 0) {
          const initialInquiry = stripLeakedActionJson(
            String(
              mDoc.preview ||
                cDoc.last_message_body ||
                cDoc.text ||
                cDoc.preview ||
                lead?.message ||
                lead?.interest ||
                '',
            ),
          ).trim();
          if (initialInquiry && initialInquiry.toLowerCase() !== 'no messages yet') {
            const ts =
              dateValue(
                cDoc.lastInboundAt ??
                  cDoc.created_at ??
                  cDoc.createdAt ??
                  mDoc.time ??
                  lead?.createdAt ??
                  cDoc.updatedAt,
              ) || '';
            pushMsg({
              id: `init_${convId}`,
              sender: 'customer',
              text: initialInquiry,
              timestampIso: ts,
            });
          }
        }

        // Inject real Takeover / Handoff system markers into chronological thread timeline
        for (const ev of takeoverEvents) {
          pushMsg({
            id: `sys_${ev.id}`,
            sender: 'system',
            text: ev.reason,
            timestampIso: ev.timestampIso,
            actorLabel: ev.actorName,
            eventKind: ev.kind === 'takeover' ? 'takeover' : 'handoff',
          });
        }

        const messages = [...messageMap.values()].sort((a, b) => {
          const ta = safeDate(a.timestampIso)?.getTime() ?? 0;
          const tb = safeDate(b.timestampIso)?.getTime() ?? 0;
          return ta - tb;
        });

        const lastChatBubble = [...messages].reverse().find(m => m.sender !== 'system');
        const preview =
          stripLeakedActionJson(
            String(
              lastChatBubble?.text ||
                mDoc.preview ||
                cDoc.last_message_body ||
                cDoc.preview ||
                cDoc.text ||
                lead?.message ||
                (hasTakeoverEvent ? 'Take over conversation' : ''),
            ),
          ).trim() || '—';

        const createdAt =
          dateValue(
            cDoc.created_at ??
              cDoc.createdAt ??
              lead?.createdAt ??
              assign?.assignedAt ??
              mDoc.time ??
              cDoc.updatedAt,
          ) || '';

        const updatedAt =
          dateValue(
            mDoc.time ??
              cDoc.updated_at ??
              cDoc.updatedAt ??
              cDoc.lastInboundAt ??
              reviewMeta?.updatedAt ??
              assign?.updatedAt ??
              takeoverEvents.at(-1)?.timestampIso ??
              createdAt,
          ) || createdAt;

        const isTransferCandidate = Boolean(
          hasTakeoverEvent ||
            takeoverEvents.length > 0 ||
            assign?.assignmentReason === 'handoff' ||
            assign?.assignmentReason === 'manual' ||
            Boolean(reviewMeta?.transferStatus) ||
            Boolean(reviewMeta?.assignedAgentName) ||
            /^(handoff|human handoff|human_takeover|transferred)$/i.test(String(cDoc.status ?? '')),
        );

        const primaryEventKind: AdminEventKind = hasTakeoverEvent
          ? 'takeover'
          : takeoverEvents.length > 0 || assign?.assignmentReason === 'handoff'
            ? 'handoff'
            : 'manual_transfer';

        const transferStatus = mapRawTransferStatus(
          cDoc.status ?? assign?.status,
          reviewMeta,
          takenOver,
          Boolean(assigneeName),
        );

        const convReports = reportsByConvId.get(convId) ?? [];
        const stageRaw = String(
          assign?.stage ?? mDoc.stage ?? cDoc.stage ?? lead?.stage ?? '',
        ).trim();

        threads.push({
          key: `${tid}::${convId}`,
          conversationId: convId,
          workspaceId: tid,
          workspaceName,
          workspaceOwnerUid,
          workspaceOwnerName,
          workspaceOwnerEmail,
          leadId: lead?.id ? String(lead.id) : rawLeadId || undefined,
          unifiedAssignmentKey: assign?.unifiedKey ? String(assign.unifiedKey) : undefined,
          customerName,
          initials: computeInitials(customerName),
          avatar:
            typeof mDoc.avatar === 'string' && mDoc.avatar.startsWith('https://')
              ? mDoc.avatar
              : typeof cDoc.avatar_url === 'string' && cDoc.avatar_url.startsWith('https://')
                ? cDoc.avatar_url
                : undefined,
          channel,
          preview,
          updatedAt,
          createdAt,
          unread: Math.max(0, Number(mDoc.unread ?? cDoc.unread_count ?? cDoc.unread ?? 0)),
          stage: stageRaw || 'Lead',
          phone: String(cDoc.phone ?? mDoc.phone ?? assign?.customerPhone ?? lead?.phone ?? ''),
          email: emailCandidate || String(lead?.email ?? ''),
          assigneeId,
          assigneeName,
          ...(assigneeEmail ? { assigneeEmail } : {}),
          takenOver,
          aiAutoReply,
          hasTakeoverEvent,
          isTransferCandidate,
          primaryEventKind,
          transferStatus,
          takeoverEvents,
          messages,
          reports: convReports,
          latestReport: convReports[0],
          reviewNotes: String(reviewMeta?.reviewNotes ?? ''),
        });
      }
    }

    threads.sort((a, b) => {
      const ta = safeDate(a.updatedAt)?.getTime() ?? 0;
      const tb = safeDate(b.updatedAt)?.getTime() ?? 0;
      return tb - ta;
    });

    const transfers = threads.filter(t => t.isTransferCandidate);

    const kpis = {
      totalConversations: threads.length,
      totalTransfers: transfers.length,
      transferredForFollowUp: transfers.filter(t => t.transferStatus === 'transferred').length,
      underReview: transfers.filter(
        t => t.transferStatus === 'under_review' || t.transferStatus === 'awaiting_reply',
      ).length,
      closed: transfers.filter(t => t.transferStatus === 'closed').length,
      takeoverCount: transfers.filter(t => t.hasTakeoverEvent).length,
    };

    workspaceList.sort((a, b) => a.name.localeCompare(b.name));

    return {
      threads,
      transfers,
      // Include reports whose original conversation is no longer in the live list.
      reports: Object.values(bundlesByTenant).flatMap(bundle => bundle.reports)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      kpis,
      workspaces: workspaceList,
      assignees: [...assigneeDirectory.values()],
    };
  }, [management.records, management.tenants, management.users, bundlesByTenant]);

  return {
    ...computed,
    loading: management.loading,
    error: management.error,
    sourceErrors: management.sourceErrors,
    currentAdmin: {
      uid: user?.id || primaryAuth.currentUser?.uid || '',
      name: user?.name || 'Admin',
      role: role || 'ADMIN',
    },
  };
}

export async function sendConversationEvaluationReport(input: {
  thread: Pick<
    AdminConversationThread,
    | 'workspaceId'
    | 'workspaceName'
    | 'workspaceOwnerUid'
    | 'workspaceOwnerName'
    | 'workspaceOwnerEmail'
    | 'assigneeId'
    | 'assigneeName'
    | 'assigneeEmail'
    | 'conversationId'
    | 'leadId'
    | 'customerName'
    | 'channel'
  >;
  criteria: ConversationEvaluationCriteria;
  overallRating: number;
  verdict: EvaluationVerdict;
  title: string;
  executiveSummary: string;
  strengths: string;
  improvements: string;
  recommendations: string;
  adminUid: string;
  adminName: string;
}): Promise<ConversationEvaluationReport> {
  const { thread, criteria, verdict, adminUid, adminName } = input;
  if (!primaryAuth.currentUser) {
    throw new Error('Administrator session is required to send evaluation reports.');
  }

  const reportId = `rpt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const clampedOverall = Math.round(Math.min(5, Math.max(1, input.overallRating)) * 10) / 10;

  const hasDirectAgentUid = Boolean(
    thread.assigneeId &&
      !thread.assigneeId.startsWith('team_') &&
      !thread.assigneeId.startsWith('custom_'),
  );
  const targetUserId =
    (hasDirectAgentUid ? thread.assigneeId : '') ||
    thread.workspaceOwnerUid ||
    thread.assigneeId ||
    '';
  const targetUserName =
    thread.assigneeName || thread.workspaceOwnerName || thread.workspaceName;
  const targetUserEmail = thread.assigneeEmail || thread.workspaceOwnerEmail || '';

  const report: ConversationEvaluationReport = {
    id: reportId,
    tenantId: thread.workspaceId,
    workspaceName: thread.workspaceName,
    ...(targetUserId ? { targetUserId } : {}),
    ...(targetUserName ? { targetUserName } : {}),
    ...(targetUserEmail ? { targetUserEmail } : {}),
    ...(thread.assigneeId ? { assignedAgentId: thread.assigneeId } : {}),
    ...(thread.assigneeName ? { assignedAgentName: thread.assigneeName } : {}),
    conversationId: thread.conversationId,
    ...(thread.leadId ? { leadId: thread.leadId } : {}),
    customerName: thread.customerName,
    channel: thread.channel,
    overallRating: clampedOverall,
    criteria: {
      responseSpeed: Math.min(5, Math.max(1, Math.round(criteria.responseSpeed))),
      communicationTone: Math.min(5, Math.max(1, Math.round(criteria.communicationTone))),
      accuracyResolution: Math.min(5, Math.max(1, Math.round(criteria.accuracyResolution))),
      followUpConversion: Math.min(5, Math.max(1, Math.round(criteria.followUpConversion))),
    },
    verdict,
    title: input.title.trim(),
    executiveSummary: input.executiveSummary.trim(),
    strengths: input.strengths.trim(),
    improvements: input.improvements.trim(),
    recommendations: input.recommendations.trim(),
    createdByUid: adminUid,
    createdByName: adminName || 'Admin',
    createdAt: nowIso,
    acknowledgedBy: [],
  };

  await setDoc(
    doc(primaryDb, 'settings', `conversationReports_${thread.workspaceId}`, 'items', reportId),
    report,
    { merge: true },
  );

  const safeConvKey = safeConversationDocKey(thread.conversationId);
  await setDoc(
    doc(primaryDb, 'settings', `adminTransferReviews_${thread.workspaceId}`, 'items', safeConvKey),
    {
      id: safeConvKey,
      tenantId: thread.workspaceId,
      conversationId: thread.conversationId,
      latestRating: clampedOverall,
      latestVerdict: verdict,
      lastEvaluatedAt: nowIso,
      updatedAt: nowIso,
      updatedByUid: adminUid,
      updatedByName: adminName || 'Admin',
    },
    { merge: true },
  ).catch(() => null);

  const verdictArMap: Record<EvaluationVerdict, string> = {
    excellent: 'ممتاز',
    good: 'جيد',
    needs_improvement: 'يحتاج تحسين',
    critical: 'يتطلب متابعة عاجلة',
  };
  const verdictEnMap: Record<EvaluationVerdict, string> = {
    excellent: 'Excellent',
    good: 'Good',
    needs_improvement: 'Needs Improvement',
    critical: 'Action Required',
  };

  const deepLink = `/dashboard/inbox?conversationId=${encodeURIComponent(thread.conversationId)}&reportId=${encodeURIComponent(reportId)}`;
  const recipientIds = [
    ...new Set(
      [thread.workspaceOwnerUid, thread.assigneeId, 'owner', '*'].filter(
        (id): id is string => Boolean(id && id.trim()),
      ),
    ),
  ];
  const recipientEmails = [
    ...new Set(
      [thread.assigneeEmail, thread.workspaceOwnerEmail].filter(
        (em): em is string => Boolean(em && em.trim()),
      ),
    ),
  ];

  await pushWorkspaceNotification(
    thread.workspaceId,
    {
      id: `eval_${reportId}`,
      type: 'conversation.evaluation',
      category: 'Support',
      recipientIds,
      recipientEmails,
      ...(thread.assigneeId || targetUserId
        ? { agentId: thread.assigneeId || targetUserId }
        : {}),
      ...(targetUserName ? { agentName: targetUserName } : {}),
      titleEn: `Admin Evaluation Report (${clampedOverall}★): ${thread.customerName}`,
      titleAr: `تقرير تقييم محادثة من الإدارة (${clampedOverall}★): ${thread.customerName}`,
      detailEn: `${report.title || verdictEnMap[verdict]} — Sent to your workspace for review.`,
      detailAr: `${report.title || verdictArMap[verdict]} — تم إرسال التقرير إليك لمراجعة جودة المحادثة والتوصيات.`,
      deepLink,
      conversationId: thread.conversationId,
      ...(thread.leadId ? { leadId: thread.leadId } : {}),
    },
    primaryDb,
  );

  return report;
}

export async function assignAdminConversations(params: {
  threads: Pick<
    AdminConversationThread,
    | 'workspaceId'
    | 'conversationId'
    | 'leadId'
    | 'unifiedAssignmentKey'
    | 'customerName'
    | 'email'
    | 'phone'
    | 'channel'
  >[];
  assignee: { id: string; name: string; role?: string; email?: string };
  adminUid: string;
  adminName: string;
}): Promise<void> {
  if (!primaryAuth.currentUser || !params.threads.length) return;
  const nowIso = new Date().toISOString();

  await Promise.all(
    params.threads.map(async t => {
      const safeKey = safeConversationDocKey(t.conversationId);
      const unifiedKey = t.unifiedAssignmentKey || `conv_${safeKey}`;

      await setDoc(
        doc(primaryDb, 'settings', `adminTransferReviews_${t.workspaceId}`, 'items', safeKey),
        {
          id: safeKey,
          tenantId: t.workspaceId,
          conversationId: t.conversationId,
          assignedAgentId: params.assignee.id,
          assignedAgentName: params.assignee.name,
          transferStatus: 'transferred' as AdminTransferStatus,
          updatedAt: nowIso,
          updatedByUid: params.adminUid,
          updatedByName: params.adminName,
        },
        { merge: true },
      );

      await setDoc(
        doc(primaryDb, 'settings', `supportRouting_${t.workspaceId}`, 'assignments', unifiedKey),
        {
          id: unifiedKey,
          unifiedKey,
          tenantId: t.workspaceId,
          ...(t.leadId ? { leadId: t.leadId } : {}),
          conversationIds: [t.conversationId],
          customerName: t.customerName,
          ...(t.email ? { customerEmail: t.email } : {}),
          ...(t.phone ? { customerPhone: t.phone } : {}),
          channel: t.channel,
          assignedTo: params.assignee.id,
          assignedAgentName: params.assignee.name,
          assignedAgentRole: params.assignee.role || 'Support',
          ...(params.assignee.email ? { assignedAgentEmail: params.assignee.email } : {}),
          assignmentReason: 'manual',
          status: 'open',
          assignedAt: nowIso,
          updatedAt: nowIso,
          updatedBy: params.adminUid,
        },
        { merge: true },
      ).catch(() => null);

      await pushWorkspaceNotification(
        t.workspaceId,
        {
          type: 'lead.assigned',
          category: 'Support',
          recipientIds: ['*', 'owner', ...(params.assignee.id ? [params.assignee.id] : [])],
          recipientEmails: params.assignee.email ? [params.assignee.email] : [],
          titleEn: `Conversation Assigned for Follow-up: ${t.customerName}`,
          titleAr: `تم تعيين محادثة للمتابعة: ${t.customerName}`,
          detailEn: `Assigned to ${params.assignee.name} by platform administration`,
          detailAr: `تم التعيين إلى ${params.assignee.name} من قِبل إدارة المنصة`,
          deepLink: `/dashboard/inbox?conversationId=${encodeURIComponent(t.conversationId)}`,
          conversationId: t.conversationId,
          ...(t.leadId ? { leadId: t.leadId } : {}),
          agentId: params.assignee.id,
          agentName: params.assignee.name,
        },
        primaryDb,
      );
    }),
  );
}

export async function updateAdminTransfersStatus(params: {
  threads: Pick<
    AdminConversationThread,
    'workspaceId' | 'conversationId' | 'unifiedAssignmentKey' | 'customerName'
  >[];
  status: AdminTransferStatus;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  if (!primaryAuth.currentUser || !params.threads.length) return;
  const nowIso = new Date().toISOString();

  await Promise.all(
    params.threads.map(async t => {
      const safeKey = safeConversationDocKey(t.conversationId);
      await setDoc(
        doc(primaryDb, 'settings', `adminTransferReviews_${t.workspaceId}`, 'items', safeKey),
        {
          id: safeKey,
          tenantId: t.workspaceId,
          conversationId: t.conversationId,
          transferStatus: params.status,
          updatedAt: nowIso,
          updatedByUid: params.adminUid,
          updatedByName: params.adminName,
        },
        { merge: true },
      );

      if (t.unifiedAssignmentKey) {
        await setDoc(
          doc(primaryDb, 'settings', `supportRouting_${t.workspaceId}`, 'assignments', t.unifiedAssignmentKey),
          {
            status: params.status === 'closed' ? 'resolved' : 'open',
            updatedAt: nowIso,
            updatedBy: params.adminUid,
          },
          { merge: true },
        ).catch(() => null);
      }
    }),
  );
}

export async function saveAdminReviewNotes(params: {
  workspaceId: string;
  conversationId: string;
  reviewNotes: string;
  transferStatus?: AdminTransferStatus;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  if (!primaryAuth.currentUser) return;
  const nowIso = new Date().toISOString();
  const safeKey = safeConversationDocKey(params.conversationId);

  await setDoc(
    doc(primaryDb, 'settings', `adminTransferReviews_${params.workspaceId}`, 'items', safeKey),
    {
      id: safeKey,
      tenantId: params.workspaceId,
      conversationId: params.conversationId,
      reviewNotes: params.reviewNotes.trim(),
      ...(params.transferStatus ? { transferStatus: params.transferStatus } : {}),
      updatedAt: nowIso,
      updatedByUid: params.adminUid,
      updatedByName: params.adminName,
    },
    { merge: true },
  );
}
