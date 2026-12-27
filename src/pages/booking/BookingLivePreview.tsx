import { useCurrency } from '../../context/CurrencyContext';
import { useUILanguage, translateText } from '../../i18n/display';
import { BookingBrandingFooter } from './BookingBrandingFooter';
import { useBookingBrand } from './BookingBrandHeader';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, ExternalLink, Monitor, Share2, Smartphone } from 'lucide-react';
import { showToast } from '../../utils/toast';
import {
  availableSlots,
  dateKey,
  displayedSlots,
  firstAvailableDate,
  normalizeBookingPage,
  parseDate,
  troubleshootSlots,
  KEYS,
  readAppointments,
  remainingSpots,
  useStored,
} from './model';
import type { BookingPage, Appointment } from './model';
import { Empty } from './ui';
import { BookingPageView } from './BookingPageView';
import { BookingScreeningExit, bookingLocale, screeningText } from './BookingScreeningView';
import {
  evaluateQualification,
  extractCalendarQualificationRules,
  publicScreeningQuestions,
  validQualificationQuestions,
} from '../../../functions/booking-qualification.js';
import { BookingPreviewViewport } from './BookingPreviewViewport';
import { BookingConfirmationView } from './BookingConfirmationView';
import { BookingDirectionContext } from './BookingSelect';
import { recordPendingScreeningLead } from './pendingLeadSync';
import {
  BookingTemplateShell,
  resolveBookingDesign,
  useBookingWebsiteAndTemplateCatalog,
} from './BookingTemplateShell';

export const BookingLivePreview = memo(function BookingLivePreview({
  page: draft,
  viewUrl,
  shareUrl,
}: {
  page: BookingPage;
  viewUrl?: string;
  shareUrl?: string;
}) {
  const { formatCheckoutPrice } = useCurrency();
  const { allDesigns } = useBookingWebsiteAndTemplateCatalog();
  const uiLang = useUILanguage();
  const locale = bookingLocale(uiLang, draft.language);
  const normalizedDraft = useMemo(() => normalizeBookingPage(draft), [draft]);
  const page = { ...normalizedDraft, language: locale.lang };
  const activeDesign = resolveBookingDesign(page, allDesigns);
  const bookingBrand = useBookingBrand(page);
  const effectiveBrandColor = activeDesign?.color || bookingBrand.color;
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [copied, setCopied] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });

  const resolvedShareTarget = shareUrl || viewUrl;
  const handleShare = async () => {
    if (!resolvedShareTarget) return;
    const fullUrl = resolvedShareTarget.startsWith('http')
      ? resolvedShareTarget
      : `${window.location.origin}${resolvedShareTarget}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      showToast.success(translateText('Booking link copied.'));
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast.error(translateText('Could not copy booking link.'));
    }
  };

  useLayoutEffect(() => {
    const viewport = viewportRef.current,
      frame = frameRef.current;
    if (!viewport || !frame) return;
    let pending = 0;
    const measure = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const width = frame.offsetWidth,
          height = frame.offsetHeight;
        if (!width || !height) return;
        const scale = Math.min(
          1,
          Math.max(1, viewport.clientWidth - 8) / width,
          Math.max(1, viewport.clientHeight - 8) / height
        );
        setFit(current =>
          Math.abs(current.scale - scale) < 0.001 && current.height === height
            ? current
            : { scale, height }
        );
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(frame);
    measure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(pending);
    };
  }, [device]);

  const [bookings] = useStored(KEYS.appointments, readAppointments);
  const [date, setDate] = useState(() => firstAvailableDate(page, bookings));
  const [month, setMonth] = useState(() => {
    const initial = parseDate(date || dateKey(new Date(), page.hostTimezone));
    return new Date(initial.getFullYear(), initial.getMonth(), 1);
  });
  const [slot, setSlot] = useState('');
  const [choice, setChoice] = useState(page.duration);
  const [meeting, setMeeting] = useState(page.locationOptions[0] || page.location);
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [step, setStep] = useState<'time' | 'details' | 'done' | 'ineligible'>('time');
  const [previewResetKey, setPreviewResetKey] = useState(0);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [guests, setGuests] = useState<{ name: string; email: string }[]>([]);
  const [inviteeLocation, setInviteeLocation] = useState('');
  const [source, setSource] = useState('');
  const [fromAd, setFromAd] = useState<boolean | null>(null);
  const [showTroubleshoot, setShowTroubleshoot] = useState(false);

  const rules = useMemo(() => {
    const raw = extractCalendarQualificationRules(page as unknown as Record<string, unknown>);
    return validQualificationQuestions(raw) ? raw : [];
  }, [page]);
  const screeningQuestions = useMemo(() => publicScreeningQuestions(rules), [rules]);

  const duration = page.durationOptions.includes(choice) ? choice : page.duration;
  const location = page.locationOptions.includes(meeting) ? meeting : page.location;
  const zone = page.timezoneDisplay === 'locked' ? page.hostTimezone : timezone;

  const { days, count } = useMemo(() => {
    const first = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
    const totalCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const daysArr = Array.from(
      { length: Math.ceil((first + totalCount) / 7) * 7 },
      (_, i) => i - first + 1
    );
    return { days: daysArr, count: totalCount };
  }, [month]);

  const availabilitySignature = useMemo(
    () =>
      JSON.stringify([
        page.active,
        page.hostTimezone,
        page.availability,
        page.additionalWeekdayAvailability,
        page.specificDateAvailability,
        page.breaks,
        page.minNotice,
        page.maxAdvanceBooking,
        page.bufferTime,
        page.startIncrement,
        page.groupCapacity,
        page.dailyLimit,
        page.fixedDateRange.start,
        page.fixedDateRange.end,
        page.lookBusy.enabled,
        page.lookBusy.min,
        page.lookBusy.max,
        page.bookingLimits,
        page.grayOutBusy,
      ]),
    [page],
  );

  const enabledDates = useMemo(() => {
    if (!page.active) return new Set<string>();
    const set = new Set<string>();
    for (let d = 1; d <= count; d++) {
      const key = dateKey(new Date(month.getFullYear(), month.getMonth(), d));
      if (availableSlots(page, key, duration, bookings).length > 0) {
        set.add(key);
      }
    }
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availabilitySignature, duration, bookings, month, count]);

  const slots = useMemo(() => {
    return date ? displayedSlots(page, date, duration, bookings) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, availabilitySignature, duration, bookings]);

  const advance = (n: number) => {
    setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1));
    setDate('');
    setSlot('');
    setStep('time');
  };

  const resetPreview = () => {
    const nextDate = firstAvailableDate(page, bookings);
    setDate(nextDate);
    const d = parseDate(nextDate || dateKey(new Date(), page.hostTimezone));
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    setSlot('');
    setError('');
    setStep('time');
    setPreviewResetKey(k => k + 1);
  };

  const confirmation: Appointment = {
    id: 'preview',
    calendarId: page.id,
    serviceName: page.name,
    name: (
      answers.name ||
      [answers.firstName, answers.lastName].filter(Boolean).join(' ')
    ).trim(),
    email: (answers.email || '').trim().toLowerCase(),
    whatsapp: answers.whatsapp || '',
    date,
    time: slots.find(s => s.start === slot)?.time || '',
    start: slot,
    duration,
    timezone: zone,
    location,
    status: page.requireApproval || !page.free ? 'Pending' : 'Confirmed',
    source,
    fromAd,
    customAnswers: answers,
    guests,
    ...(!page.free
      ? {
          payment: {
            amount:
              page.priceType === 'hourly'
                ? (page.price * duration) / 60
                : page.priceType === 'per_attendee'
                  ? page.price * (guests.length + 1)
                  : page.price,
            currency: page.currency,
            status: 'Pending' as const,
          },
        }
      : {}),
  };

  const shellContent = (
    <div className="bk-public-shell">
      {!page.active ? (
        <Empty
          title={translateText('This booking page is turned off')}
          detail="Please contact the host to arrange an appointment."
        />
      ) : step === 'ineligible' ? (
        <BookingScreeningExit language={page.language} restart={resetPreview} />
      ) : step === 'done' ? (
        <BookingConfirmationView
          formatPrice={formatCheckoutPrice}
          success={confirmation}
          page={page}
          error=""
        >
          <button className="bk-button" onClick={resetPreview}>
            {translateText('Back to calendar')}
          </button>
        </BookingConfirmationView>
      ) : (
        <BookingPageView
          key={previewResetKey}
          formatPrice={formatCheckoutPrice}
          page={page}
          bookings={bookings}
          showTroubleshoot={showTroubleshoot}
          setShowTroubleshoot={setShowTroubleshoot}
          enabledDates={enabledDates}
          duration={duration}
          setDuration={setChoice}
          location={location}
          setLocation={setMeeting}
          displayTimezone={zone}
          setTimezone={setTimezone}
          step={step === 'details' ? 'confirm-form' : 'select-slot'}
          setStep={next =>
            setStep(current => {
              const value =
                typeof next === 'function'
                  ? next(current === 'details' ? 'confirm-form' : 'select-slot')
                  : next;
              return value === 'confirm-form' ? 'details' : 'time';
            })
          }
          error={error}
          setError={setError}
          month={month}
          changeMonth={advance}
          days={days}
          total={count}
          date={date}
          setDate={setDate}
          slot={slot}
          setSlot={setSlot}
          rescheduleId={undefined}
          slots={
            showTroubleshoot && date
              ? troubleshootSlots(page, date, duration, bookings)
              : slots.map(s => ({
                  ...s,
                  spotsLeft: remainingSpots(page, s.start, duration, bookings),
                  detail: '',
                }))
          }
          submit={e => {
            e.preventDefault();
            if (rules.length > 0) {
              const result = evaluateQualification(rules, answers);
              if (result.status === 'incomplete') {
                setError(
                  screeningText(
                    page.language,
                    'Please check your answers and complete every screening question.'
                  )
                );
                return;
              }
              if (result.status === 'ineligible') {
                void recordPendingScreeningLead({
                  page,
                  booking: confirmation,
                  answers,
                  screeningQuestions,
                });
                setError('');
                setStep('ineligible');
                return;
              }
            }
            setError('');
            setStep('done');
          }}
          answers={answers}
          setAnswers={setAnswers}
          guests={guests}
          setGuests={setGuests}
          inviteeLocation={inviteeLocation}
          setInviteeLocation={setInviteeLocation}
          source={source}
          setSource={setSource}
          fromAd={fromAd}
          setFromAd={setFromAd}
          saving={false}
          screeningQuestions={screeningQuestions}
        />
      )}
      <BookingBrandingFooter
        page={page}
        hostName={page.hostName}
        brandName={bookingBrand.name}
        brandLogoUrl={bookingBrand.logoUrl}
        visible={page.displayBranding}
      />
    </div>
  );

  return (
    <aside className="bk-editor-preview">
      <header className="bk-preview-heading">
        <div>
          <b>{translateText('Live preview')}</b>
          <small>{translateText('Changes appear as you edit.')}</small>
        </div>
        <div className="bk-preview-toolbar">
          <div className="bk-segmented" aria-label={translateText('Preview device')}>
            <button
              type="button"
              aria-label={translateText('Desktop preview')}
              aria-pressed={device === 'desktop'}
              className={device === 'desktop' ? 'active' : ''}
              onClick={() => setDevice('desktop')}
            >
              <Monitor size={15} />
            </button>
            <button
              type="button"
              aria-label={translateText('Mobile preview')}
              aria-pressed={device === 'mobile'}
              className={device === 'mobile' ? 'active' : ''}
              onClick={() => setDevice('mobile')}
            >
              <Smartphone size={15} />
            </button>
          </div>
          {viewUrl && (
            <a
              href={viewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bk-preview-action"
            >
              <ExternalLink size={13} />
              <span>{translateText('View')}</span>
            </a>
          )}
          {resolvedShareTarget && (
            <button
              type="button"
              className="bk-preview-action primary"
              onClick={() => void handleShare()}
            >
              {copied ? <Check size={13} /> : <Share2 size={13} />}
              <span>{copied ? translateText('Copied') : translateText('Share')}</span>
            </button>
          )}
        </div>
      </header>
      <div className="bk-preview-banner">
        <CalendarDays size={13} />
        <span>{translateText('Preview · Appointments are not saved here')}</span>
      </div>
      <div className="bk-preview-scroll" ref={viewportRef}>
        <div className="bk-preview-fit" style={{ height: fit.height * fit.scale }}>
          <div
            ref={frameRef}
            className={'bk-preview-frame ' + device}
            style={{
              width: device === 'mobile' ? 390 : 1040,
              maxWidth: 'none',
              transform: `translateX(-50%) scale(${fit.scale})`,
            }}
          >
            <BookingPreviewViewport mobile={device === 'mobile'}>
              <BookingDirectionContext.Provider value={locale.dir}>
                <main
                  {...locale}
                  className={
                    'bk-public h-screen overflow-hidden flex flex-col' +
                    (activeDesign ? ' is-template-framed' : '')
                  }
                  style={{ '--booking-color': effectiveBrandColor } as React.CSSProperties}
                >
                  <div className="bk-public-scroll custom-scrollbar">
                    {activeDesign ? (
                      <BookingTemplateShell
                        page={page}
                        design={activeDesign}
                        compact={device === 'mobile'}
                      >
                        {shellContent}
                      </BookingTemplateShell>
                    ) : (
                      shellContent
                    )}
                  </div>
                </main>
              </BookingDirectionContext.Provider>
            </BookingPreviewViewport>
          </div>
        </div>
      </div>
    </aside>
  );
});
