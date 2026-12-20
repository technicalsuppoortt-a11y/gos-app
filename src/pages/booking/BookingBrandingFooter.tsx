import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { CalendarDays } from 'lucide-react';
import { useBookingBrand } from './BookingBrandHeader';
import type { BookingPage } from './model';

export function BookingBrandingFooter({
  page,
  hostName,
  brandName,
  brandLogoUrl,
  visible = true,
}: {
  page?: Pick<BookingPage, 'color' | 'brandSnapshot'> | null;
  hostName?: string;
  brandName?: string;
  brandLogoUrl?: string;
  visible?: boolean;
}) {
  useUILanguage();
  const bookingBrand = useBookingBrand(page);
  if (!visible) return null;
  const hasCustomBrand = Boolean(
    brandName ||
      page?.brandSnapshot?.name ||
      bookingBrand.kit.isCustom,
  );
  const resolvedName =
    brandName ||
    (hasCustomBrand ? bookingBrand.name : '') ||
    bookingBrand.name ||
    hostName ||
    'Upklick';
  const resolvedLogo = brandLogoUrl !== undefined ? brandLogoUrl : bookingBrand.logoUrl;
  return (
    <footer className="bk-powered">
      {resolvedLogo ? (
        <img src={resolvedLogo} alt="" className="bk-powered-logo" />
      ) : (
        <CalendarDays size={13} />
      )}
      <span>
        {translateText('Powered by ')}
        <bdi>{localizeNode(resolvedName)}</bdi>
      </span>
    </footer>
  );
}

