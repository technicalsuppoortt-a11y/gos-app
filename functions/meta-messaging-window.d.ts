export function metaMessagingWindow(channel: unknown, lastInboundAt?: string | null, now?: number): {
  restricted: boolean; allowed: boolean; state: 'open' | 'closed' | 'unknown' | 'unrestricted'; expiresAt: number | null;
};
export function lastCustomerMessageAt(conversation: { last_inbound_at?: unknown; lastInboundAt?: unknown }, messages?: Array<{ sender?: unknown; direction?: unknown; role?: unknown; actor?: unknown; created_at?: unknown; time?: unknown; createdAt?: unknown }>): string | null;
