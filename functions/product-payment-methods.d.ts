export interface ProductPaymentSelectionExperience {
  paymentMethodsMode?: 'all' | 'selected';
  allowedPaymentMethods?: string[];
}

export interface ProductCheckoutMethodCandidate {
  id?: string;
  provider?: string;
  paymentOption?: string;
  type?: string;
  name?: string;
}

export interface NormalizedProductPaymentSelection {
  mode: 'all' | 'selected';
  allowed: string[];
}

export function normalizeProductPaymentSelection(
  experience?: ProductPaymentSelectionExperience | null
): NormalizedProductPaymentSelection;

export function isCheckoutMethodAllowed(
  method: ProductCheckoutMethodCandidate | null | undefined,
  experience?: ProductPaymentSelectionExperience | null
): boolean;

export function filterProductCheckoutMethods<T extends ProductCheckoutMethodCandidate>(
  methods: T[] | null | undefined,
  experience?: ProductPaymentSelectionExperience | null
): T[];

export function resolveAllowedPaymobOption(
  requestedOption: string | undefined,
  experience?: ProductPaymentSelectionExperience | null
): { allowed: boolean; paymentOption: 'card' | 'wallet' | 'any' };
