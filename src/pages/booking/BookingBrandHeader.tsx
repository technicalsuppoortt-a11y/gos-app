import { CalendarDays } from 'lucide-react';
import { useActiveBrandKit } from '../../branding/activeBrandKit';
import { DEFAULT_BRAND_NAME } from '../../backend/workspacePreferences';
import { resolveBookingColor, type BookingBrandSnapshot, type BookingPage } from './model';

/** Resolves the brand identity a booking page should render with. */
export function useBookingBrand(page?: Pick<BookingPage, 'color' | 'brandSnapshot'> | null) {
  const kit = useActiveBrandKit();
  const snapshot = page?.brandSnapshot;
  // Signed-in owners see their live Brand Kit; anonymous visitors use the saved snapshot.
  const name = (kit.isCustom ? kit.name : '') || snapshot?.name || kit.name || DEFAULT_BRAND_NAME;
  const logoUrl = (kit.isCustom ? kit.logoUrl : '') || snapshot?.logoUrl || '';
  const brandColor = kit.isCustom ? kit.primary : snapshot?.color || '';
  return { name, logoUrl, color: resolveBookingColor(page?.color, brandColor), brandColor, kit };
}

/** Snapshot of the active Brand Kit persisted with a booking page on save. */
export function bookingBrandSnapshot(kit: ReturnType<typeof useActiveBrandKit>): BookingBrandSnapshot | undefined {
  if (!kit.isCustom) return undefined;
  const logo = kit.logoUrl && (/^https:\/\//.test(kit.logoUrl) || /^\/(?!\/)/.test(kit.logoUrl) || (kit.logoUrl.startsWith('data:image/') && kit.logoUrl.length < 150_000)) ? kit.logoUrl : '';
  return { name: kit.name.slice(0, 120), logoUrl: logo, color: kit.primary };
}

export function BookingBrandHeader({ name, logoUrl, label }: { name: string; logoUrl: string; label: string }) {
  return (
    <header className="bk-public-brand">
      {logoUrl ? <img className="bk-public-brand-logo" src={logoUrl} alt={`${name} logo`} /> : <CalendarDays size={21} />}
      <b dir="auto">{name}</b>
      <span>{label}</span>
    </header>
  );
}
