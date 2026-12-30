import { useEffect, useRef } from 'react';
import { callBackend } from './firebase';

export const OFFICIAL_PLAN_IDS = {
  'direct-sales': 'official_direct_sales',
  'saas-agency': 'official_saas_agency',
  'business-setup': 'official_business_setup',
  'affiliate-partner': 'official_affiliate_partner',
} as const;

export const OFFICIAL_LINK_SLUGS = [
  'direct-sales',
  'saas-agency',
  'business-setup',
  'affiliate-partner',
] as const;

export type OfficialPlanKey = (typeof OFFICIAL_LINK_SLUGS)[number];

export const AGENCY_SUBACCOUNT_TIERS = [
  { accounts: 50, priceMonthly: 99, strikeMonthly: 300 },
  { accounts: 100, priceMonthly: 179, strikeMonthly: 450 },
  { accounts: 250, priceMonthly: 349, strikeMonthly: 800 },
  { accounts: 500, priceMonthly: 599, strikeMonthly: 1400 },
  { accounts: 1000, priceMonthly: 999, strikeMonthly: 2500 },
] as const;

export function isOfficialPlanSlug(slug: string | null | undefined): slug is OfficialPlanKey {
  if (!slug) return false;
  return (OFFICIAL_LINK_SLUGS as readonly string[]).includes(slug.trim().toLowerCase());
}

const sessionSeededKeys = new Set<string>();

/**
 * Triggers the idempotent server-side catalog seeder strictly once per session
 * when the verified official Platform Admin (`upklickofficial@gmail.com`) opens
 * `/admin/plans` or `/admin/users`. Never invokes for other admins.
 */
export function useEnsureOfficialCatalog(enabled: boolean, scopeKey = 'official') {
  const ranRef = useRef(false);
  useEffect(() => {
    if (!enabled || ranRef.current || sessionSeededKeys.has(scopeKey)) return;
    ranRef.current = true;
    sessionSeededKeys.add(scopeKey);
    void callBackend('ensureOfficialCatalog', {}).catch(() => {
      // Allow retry if transient error occurred; server guard stays strict.
      sessionSeededKeys.delete(scopeKey);
    });
  }, [enabled, scopeKey]);
}

export async function ensureOfficialPublicLink(slug: string) {
  return callBackend<{ seeded: boolean; ownerId?: string }>('ensureOfficialPublicLink', {
    slug: slug.trim().toLowerCase(),
  });
}

export interface OfficialUpgradeStatus {
  eligible: boolean;
  officialAdminId?: string;
  currentRole?: 'USER' | 'ADMIN';
  hasBusinessSetup?: boolean;
  selectedSubAccountsTier?: number | null;
  affiliate?: {
    status: 'pending' | 'active' | 'rejected' | 'suspended';
    refCode: string;
    totalClicks: number;
    totalSignups: number;
    totalCommissionUsd: number;
  } | null;
  pendingUpgradePlanIds?: string[];
}

export async function fetchOfficialUpgradeStatus(): Promise<OfficialUpgradeStatus> {
  return callBackend<OfficialUpgradeStatus>('officialUpgradeAction', {
    operation: 'getStatus',
  });
}

export async function requestOfficialPlanUpgrade(params: {
  targetPlanKey: 'saas-agency' | 'business-setup';
  selectedSubAccountsTier?: number;
  phone?: string;
  businessNiche?: string;
  note?: string;
}) {
  return callBackend<{
    success: boolean;
    requestId: string;
    planId: string;
    status: 'pending';
    requestedTierAccounts: number;
  }>('officialUpgradeAction', {
    operation: 'requestPlanUpgrade',
    ...params,
  });
}

export async function enrollOfficialAffiliate(params: {
  promotionChannel: string;
  promotionPlan?: string;
}) {
  return callBackend<{
    success: boolean;
    alreadyEnrolled: boolean;
    status: 'pending' | 'active' | 'rejected' | 'suspended';
    refCode: string;
  }>('officialUpgradeAction', {
    operation: 'enrollAffiliate',
    ...params,
  });
}
