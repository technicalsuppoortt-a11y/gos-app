import type { Asset } from './asset-model';

export type FunnelStepHealth = {
  ready: number;
  total: number;
  broken: boolean;
};

export function isFunnelPaused(item: Asset): boolean {
  return item.document.funnel.funnelActive === false;
}

export function getFunnelStepHealth(item: Asset): FunnelStepHealth {
  const pages = item.document.pages ?? [];
  const total = pages.length;
  const ready = pages.filter(page => {
    const summaryCount = (page as { sectionCount?: unknown }).sectionCount;
    const sectionCount = typeof summaryCount === 'number' ? summaryCount : (page.sections?.length ?? 0);
    return page.templateSelected !== false && sectionCount > 0;
  }).length;
  return {
    ready,
    total,
    broken: total === 0 || ready < total,
  };
}

export function funnelNeedsAttention(item: Asset): boolean {
  return !item.archived && !isFunnelPaused(item) && getFunnelStepHealth(item).broken;
}

export function getFunnelDisplayUrl(item: Asset): string {
  if (item.domain) return item.domain;
  if (item.publishedUrl) {
    return item.publishedUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  }
  return '';
}

export function formatRelativeUpdated(iso: string, language: string, nowMs: number): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.round((ms - nowMs) / 1000);
  const absSec = Math.abs(diffSec);
  try {
    const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    if (absSec < 60) return rtf.format(diffSec, 'second');
    const diffMin = Math.round(diffSec / 60);
    if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');
    const diffHour = Math.round(diffMin / 60);
    if (Math.abs(diffHour) < 24) return rtf.format(diffHour, 'hour');
    const diffDay = Math.round(diffHour / 24);
    if (Math.abs(diffDay) < 7) return rtf.format(diffDay, 'day');
    const diffWeek = Math.round(diffDay / 7);
    if (Math.abs(diffWeek) < 5) return rtf.format(diffWeek, 'week');
    const diffMonth = Math.round(diffDay / 30);
    if (Math.abs(diffMonth) < 12) return rtf.format(diffMonth, 'month');
    return rtf.format(Math.round(diffDay / 365), 'year');
  } catch {
    return formatAbsoluteUpdated(iso, language);
  }
}

export function formatAbsoluteUpdated(iso: string, language: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleDateString(language, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
