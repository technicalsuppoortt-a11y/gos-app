import React, { useCallback, useMemo } from 'react';
import {
  updateOwnAffiliatePaymentMethods,
  type AffiliatePayoutMethod,
  type AffiliatePayoutMethodConfig,
  type AffiliatePayoutMethodsConfigMap,
  type AffiliateProgramSettings,
  type AffiliateRecord,
} from '../../backend/affiliates';
import { paymentProviders, type PaymentMethod } from '../../backend/paymentMethods';
import { PaymentMethodsPanel } from '../settings/PaymentMethodsPanel';

export interface AffiliatePaymentMethodsPanelProps {
  uid: string;
  profile: AffiliateRecord;
  programSettings?: AffiliateProgramSettings;
}

const AFFILIATE_TO_PANEL_PROVIDER: Record<AffiliatePayoutMethod, string> = {
  vodafone_cash: 'vodafone',
  instapay: 'instapay',
  etisalat_cash: 'etisalat',
  orange_cash: 'orange',
  bank_transfer: 'bank',
  stc_pay: 'stc',
  paymob: 'paymob',
  paypal: 'paypal',
  stripe: 'stripe',
  wise: 'bank',
};

const PANEL_TO_AFFILIATE_METHOD: Record<string, AffiliatePayoutMethod> = {
  vodafone: 'vodafone_cash',
  instapay: 'instapay',
  etisalat: 'etisalat_cash',
  orange: 'orange_cash',
  bank: 'bank_transfer',
  stc: 'stc_pay',
  paymob: 'paymob',
  paypal: 'paypal',
  stripe: 'stripe',
};

export const AffiliatePaymentMethodsPanel: React.FC<AffiliatePaymentMethodsPanelProps> = ({
  uid,
  profile,
}) => {
  const methods = useMemo<PaymentMethod[]>(() => {
    const raw = profile.payoutMethodsConfig || {};
    const entries = Object.entries(raw) as [AffiliatePayoutMethod, AffiliatePayoutMethodConfig | undefined][];
    const list: PaymentMethod[] = [];
    const seenProviders = new Set<string>();

    const pushEntry = (affId: AffiliatePayoutMethod, cfg: AffiliatePayoutMethodConfig) => {
      if (affId === 'wise') return;
      const providerKey = AFFILIATE_TO_PANEL_PROVIDER[affId];
      const spec = paymentProviders.find(([key]) => key === providerKey);
      if (!providerKey || !spec || seenProviders.has(providerKey)) return;
      const cleanAccount = (cfg.iban || cfg.details || '').trim();
      if (!cleanAccount) return;
      seenProviders.add(providerKey);
      list.push({
        id: providerKey,
        provider: providerKey,
        name: spec[1],
        type: spec[2],
        account: cleanAccount,
        ...(cfg.bankName ? { bankName: cfg.bankName } : {}),
        ...(cfg.accountHolder ? { accountHolder: cfg.accountHolder } : {}),
        ...(cfg.iban ? { iban: cfg.iban } : {}),
        instructions: cfg.instructions || '',
        enabled: Boolean(cfg.enabled),
        status: 'Configured',
      });
    };

    for (const [affId, cfg] of entries) {
      if (cfg) pushEntry(affId, cfg);
    }

    if (list.length === 0 && profile.payoutMethod && profile.payoutDetails?.trim()) {
      pushEntry(profile.payoutMethod, {
        enabled: true,
        details: profile.payoutDetails.trim(),
      });
    }

    return list;
  }, [profile.payoutMethodsConfig, profile.payoutMethod, profile.payoutDetails]);

  const handleSave = useCallback(
    async (next: PaymentMethod[]) => {
      const nextMap: AffiliatePayoutMethodsConfigMap = {};
      const nowIso = new Date().toISOString();

      // Preserve legacy Wise record if one existed untouched on an older document
      if (profile.payoutMethodsConfig?.wise) {
        nextMap.wise = profile.payoutMethodsConfig.wise;
      }

      for (const item of next) {
        const affId = PANEL_TO_AFFILIATE_METHOD[item.provider];
        if (!affId) continue;
        const cleanIban = (item.iban || '').replace(/\s/g, '').toUpperCase();
        const cleanDetails =
          affId === 'bank_transfer'
            ? cleanIban || item.account.trim()
            : item.account.trim();
        if (!cleanDetails) continue;

        nextMap[affId] = {
          enabled: Boolean(item.enabled),
          details: cleanDetails,
          ...(item.instructions?.trim() ? { instructions: item.instructions.trim() } : {}),
          ...(affId === 'bank_transfer' && item.bankName?.trim()
            ? { bankName: item.bankName.trim() }
            : {}),
          ...(affId === 'bank_transfer' && item.accountHolder?.trim()
            ? { accountHolder: item.accountHolder.trim() }
            : {}),
          ...(affId === 'bank_transfer' && cleanIban ? { iban: cleanIban } : {}),
          updatedAt: nowIso,
        };
      }

      const enabledIds = (Object.keys(nextMap) as AffiliatePayoutMethod[]).filter(
        id => nextMap[id]?.enabled,
      );
      const allIds = Object.keys(nextMap) as AffiliatePayoutMethod[];
      const nextPrimary: AffiliatePayoutMethod = enabledIds.includes(profile.payoutMethod)
        ? profile.payoutMethod
        : enabledIds[0] || allIds[0] || 'bank_transfer';
      const nextDetails = nextMap[nextPrimary]?.details || nextMap[nextPrimary]?.iban || '';

      await updateOwnAffiliatePaymentMethods(uid, {
        payoutMethod: nextPrimary,
        payoutDetails: nextDetails,
        payoutMethodsConfig: nextMap,
      });
    },
    [uid, profile.payoutMethod, profile.payoutMethodsConfig],
  );

  return (
    <PaymentMethodsPanel
      mode="affiliate-payout"
      affiliateAdapter={{
        ownerId: uid,
        methods,
        loading: false,
        error: '',
        save: handleSave,
      }}
    />
  );
};
