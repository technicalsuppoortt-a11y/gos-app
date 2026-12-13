const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Conservative standard-window guard. Tags never extend an automated free-text reply. */
export function metaMessagingWindow(channel, lastInboundAt, now = Date.now()) {
  const restricted = ['facebook', 'messenger', 'instagram', 'whatsapp'].includes(String(channel).toLowerCase());
  if (!restricted) return { restricted: false, allowed: true, state: 'unrestricted', expiresAt: null };
  const inbound = typeof lastInboundAt === 'string' && lastInboundAt.trim() ? Date.parse(lastInboundAt) : NaN;
  if (!Number.isFinite(inbound) || inbound > now) return { restricted: true, allowed: false, state: 'unknown', expiresAt: null };
  const expiresAt = inbound + WINDOW_MS;
  return { restricted: true, allowed: now < expiresAt, state: now < expiresAt ? 'open' : 'closed', expiresAt };
}

/** Read only inbound customer timestamps; outbound messages must never reset the window. */
export function lastCustomerMessageAt(conversation, messages = []) {
  const candidates = [conversation?.last_inbound_at, conversation?.lastInboundAt];
  for (const message of messages) {
    const inbound = message.sender === 'customer' || message.direction === 'inbound' ||
      message.role === 'user' && message.direction !== 'outbound' && !['agent', 'owner', 'ai', 'assistant'].includes(message.actor);
    if (inbound) candidates.push(message.created_at || message.time || message.createdAt);
  }
  const times = candidates.filter(value => typeof value === 'string' && value.trim()).map(value => Date.parse(value)).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}
