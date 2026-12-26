export function isActiveWorkspaceLead(lead: unknown): boolean {
  if (!lead || typeof lead !== 'object') return false;
  const rec = lead as Record<string, unknown>;
  return (
    rec.archived !== true &&
    rec.preview !== true &&
    rec.sample !== true &&
    rec.sampleData !== true
  );
}

export function isQualifiedWorkspaceLead(lead: unknown): boolean {
  if (!lead || typeof lead !== 'object') return false;
  const rec = lead as Record<string, unknown>;
  if (rec.qualificationStatus === 'Qualified') return true;
  const stage = String(rec.stage || rec.lifecycleStage || '').toUpperCase();
  return stage === 'QUALIFIED';
}

export function mergeUniqueActiveLeads<T extends { id: string }>(
  firestoreLeads: readonly T[],
  crmLeads: readonly T[],
): T[] {
  const byId = new Map<string, T>();
  for (const lead of firestoreLeads) {
    if (!lead?.id || !isActiveWorkspaceLead(lead)) continue;
    byId.set(lead.id, lead);
  }
  for (const lead of crmLeads) {
    if (!lead?.id) continue;
    if (!isActiveWorkspaceLead(lead)) {
      byId.delete(lead.id);
      continue;
    }
    byId.set(lead.id, lead);
  }
  return [...byId.values()];
}

export function countWorkspaceFunnels(
  assets: readonly { archived?: boolean; kind?: string; formAsset?: boolean }[],
): number {
  return assets.filter(a => !a.archived && a.kind === 'funnel' && !a.formAsset).length;
}

export function countWorkspaceWebsites(
  assets: readonly { archived?: boolean; kind?: string; formAsset?: boolean }[],
): number {
  return assets.filter(a => !a.archived && a.kind === 'website' && !a.formAsset).length;
}

export function countWorkspaceForms(
  assets: readonly { archived?: boolean; formAsset?: boolean }[],
): number {
  return assets.filter(a => !a.archived && Boolean(a.formAsset)).length;
}

export function countWorkspaceProducts(
  products: readonly { archived?: boolean; preview?: boolean }[],
): number {
  return products.filter(p => !p.archived && !p.preview).length;
}

export function countActiveBookings(
  bookings: readonly { status?: string }[],
): number {
  return bookings.filter(b => String(b.status || '').toLowerCase() !== 'canceled').length;
}
