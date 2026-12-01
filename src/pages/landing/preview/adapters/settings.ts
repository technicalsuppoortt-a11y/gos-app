// Keep the demo connection shape aligned with the live settings adapter.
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

// Keep the demo connection shape aligned with the live settings adapter.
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

export async function firebaseSettingsRequest<T>(path: string): Promise<T> {
  if (path === '/settings') return { profile: { name: 'Mohamed Joe', email: 'demo@example.com', title: 'Business Owner', bio: 'Demo workspace', phone: '', photo: '' }, integrations: {} } as T;
  if (path === '/team') return { members: [] } as T;
  throw new Error('This is a read-only demonstration.');
}
