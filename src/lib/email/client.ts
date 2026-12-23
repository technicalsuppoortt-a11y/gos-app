import { backendError, callBackend } from '../../backend/firebase';

export interface EmailDnsRecord {
  id: string;
  type: string;
  host: string;
  fullHost: string;
  value: string;
  purpose: string;
  ttl: string;
  verified?: boolean;
}

export interface EmailProviderSettings {
  enabled: boolean;
  mode: 'custom_domain' | 'email_identity';
  senderName: string;
  replyToEmail: string;
  verifiedSenderEmail: string;
  emailIdentityVerified: boolean;
  customDomain: string;
  customFromLocal: string;
  customFromEmail: string;
  brandLogoUrl: string;
  footerText: string;
  domainVerified: boolean;
  sesIdentityVerified: boolean;
  dkimTokens: string[];
  records: EmailDnsRecord[];
  updatedAt?: string;
}

export interface EmailSenderIdentity {
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  brandName: string;
  displayFrom: string;
  verified: boolean;
  footerText?: string;
}

export interface EmailCampaignSummary {
  id: string;
  name: string;
  subject: string;
  fromEmail: string;
  totalRecipients: number;
  sent: number;
  failed: number;
  simulated: number;
  skipped: number;
  status: string;
  createdAt: string;
}

export interface EmailPlatformSummary {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPassword: boolean;
  maskedSmtpPassword: string;
  emailFrom: string;
  awsAccessKeyId: string;
  hasAwsSecret: boolean;
  maskedAwsSecret: string;
  awsRegion: string;
  smtpConfigured: boolean;
  awsConfigured: boolean;
  configured: boolean;
}

export interface SesIdentity {
  name: string;
  type: string;
  sendingEnabled: boolean;
  status: string;
  verified: boolean;
}

async function emailCall<T>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  try {
    return await callBackend<T>('emailProvider', {
      operation,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      ...payload,
    }, 120000);
  } catch (error) {
    const message = backendError(error);
    const unavailable = /not-found|not found|internal|unavailable|cors|failed to fetch/i.test(message);
    throw new Error(unavailable
      ? `${message} Deploy the emailProvider Cloud Function, then connect Amazon SES from Super Admin → Email Provider.`
      : message);
  }
}

export const EmailClient = {
  getSettings: () => emailCall<{ settings: EmailProviderSettings; identity: EmailSenderIdentity; sesConfigured: boolean; awsIamConfigured: boolean; creditSummary?: { emailCredits: number; workspaceCredits: number } }>('getSettings'),
  saveSettings: (settings: Partial<EmailProviderSettings>) => emailCall<{ settings: EmailProviderSettings; identity: EmailSenderIdentity }>('saveSettings', { settings }),
  verifyIdentity: (payload: { type: 'email' | 'domain'; email?: string; domain?: string; customFromLocal?: string; autoConfigureDns?: boolean }) =>
    emailCall<{ settings: EmailProviderSettings; identity: EmailSenderIdentity; records?: EmailDnsRecord[]; emailVerified?: boolean; verificationEmailSent?: boolean; domainVerified?: boolean; autoConfigured?: boolean; autoConfigureError?: string | null; ownedInWorkspace?: boolean; dkimStatus?: string }>('verifyIdentity', payload),
  // The interface language decides the greeting, footer and unsubscribe text of the email.
  sendCampaign: (payload: Record<string, unknown>) => emailCall<{ success: boolean; sent: number; failed: number; simulated: number; skipped: number; metered: boolean; results: { email: string; status: string; error?: string }[] }>('sendCampaign', { locale: typeof document !== 'undefined' ? document.documentElement.lang : undefined, ...payload }),
  listCampaigns: () => emailCall<{ campaigns: EmailCampaignSummary[] }>('listCampaigns'),
  deleteCampaign: (campaignId: string) => emailCall<{ success: boolean }>('deleteCampaign', { campaignId }),
  getPlatformConfig: () => emailCall<{ config: EmailPlatformSummary }>('getPlatformConfig'),
  savePlatformConfig: (config: Record<string, unknown>) => emailCall<{ config: EmailPlatformSummary }>('savePlatformConfig', { config }),
  testPlatformConfig: (config: Record<string, unknown>) => emailCall<{ smtp: { ok: boolean; error?: string; configured?: boolean }; awsOk: boolean; awsError: string; identities: SesIdentity[] }>('testPlatformConfig', { config }),
  listIdentities: () => emailCall<{ identities: SesIdentity[] }>('listIdentities'),
  sendPlatformEmail: (payload: Record<string, unknown>) => emailCall<{ success: boolean; simulated: boolean; error?: string }>('sendPlatformEmail', payload),
  unsubscribe: (token: string) => emailCall<{ success: boolean; email: string }>('unsubscribe', { token }),
};
