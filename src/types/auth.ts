export type PlatformTeamRole = 'SUPER_ADMIN' | 'PLATFORM_SUPPORT' | 'PLATFORM_FINANCE';
export type AffiliateAccountStatus = 'pending' | 'active' | 'rejected' | 'suspended';
export type Role = 'USER' | 'ADMIN' | 'CUSTOMER' | 'AFFILIATE' | PlatformTeamRole;

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  requiresPasswordChange?: boolean;
  mustChangePassword?: boolean;
  accountType?: 'agency';
  billingOwnerId?: string;
  supportParentId?: string;
  /** On a team member: the admin that the workspace they work in belongs to. */
  workspaceAdminId?: string;
  applyFreePlan?: boolean;
  cashWalletRestricted?: boolean;
  allowedTabs?: string[];
  adminPermissions?: string[];
  parentAdminId?: string;
  isTeamMember?: boolean;
  teamRole?: string;
  ownerId?: string;
  ownerName?: string;
  ownerEmail?: string;
  affiliateStatus?: AffiliateAccountStatus;
  affiliateCode?: string;
  mfaEnabled?: boolean;
}

export interface Tenant {
  id: string;
  name: string;
  domain?: string;
  logo?: string;
}

export interface AuthState {
  impersonation: StoredAuth | null;
  isAuthenticated: boolean;
  user: User | null;
  role: Role | null;
  tenant: Tenant | null;
  token: string | null;
}

export interface StoredAuth {
  user: User;
  role: Role;
  tenant: Tenant | null;
  token: string;
}
