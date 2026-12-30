import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, CalendarDays, ExternalLink, Loader2, PencilLine, X } from 'lucide-react';
import { bookingFrameUrl, handVisitor, useBookingNews, type BookingNews } from './bookingInCall';
import { useCopy } from './copy';
import type { CallRecord } from './desk';
import type { Visitor } from './liveApi';

const SLOW_MS = 15_000;
/** The booking page itself, inside the page the visitor is on: they pick the time, fill in the form and see the confirmation without leaving the call. */
export function BookingFrame({ slug, visitor, bookingId, onNews }: { slug: string; /** What they told somebody else on the call, such as the assistant. */ visitor?: Visitor; /** An appointment to move or cancel. */ bookingId?: string; onNews?: (news: BookingNews) => void }) {
  const { t } = useCopy(), frame = useRef<HTMLIFrameElement>(null);
  // Before the frame starts to load, because it reads this at once.
  useState(() => handVisitor(visitor ?? {}));
  const [ready, setReady] = useState(false), [slow, setSlow] = useState(false);
  useBookingNews(frame, news => { setReady(true); onNews?.(news); });
  useEffect(() => { if (ready) return; const timer = window.setTimeout(() => setSlow(true), SLOW_MS); return () => window.clearTimeout(timer); }, [ready]);
  return (
    <div className="slv-booking" data-ready={ready || slow}>
      <iframe ref={frame} src={bookingFrameUrl(slug, bookingId)} title={t('Pick a time', 'اختر موعدًا')} />
      {!ready && <p role="status">{slow ? <a href={bookingFrameUrl(slug, bookingId).replace('in=call', '')} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />{t('The calendar does not open here? Open it in a new tab.', 'لا يفتح التقويم هنا؟ افتحه في صفحة جديدة.')}</a> : <><Loader2 size={22} className="sac-spin" />{t('The calendar is opening', 'جارٍ فتح التقويم')}</>}</p>}
    </div>
  );
}

/** The same calendar over the page, for a visitor who is not on a call. Closing it brings them back to where they were. */
export function BookingSheet({ slug, bookingId, onNews, onClose }: { slug: string; bookingId?: string; onNews?: (news: BookingNews) => void; onClose: () => void }) {
  const { t } = useCopy(), sheet = useRef<HTMLDialogElement>(null), [done, setDone] = useState(false);
  useEffect(() => { sheet.current?.showModal(); }, []);
  return (
    <dialog ref={sheet} className="slv-sheet" aria-label={t('Pick a time', 'اختر موعدًا')} onClose={onClose}>
      <header><b>{t('Pick a time', 'اختر موعدًا')}</b><button type="button" className={done ? 'sac-primary' : 'slv-sheet-close'} aria-label={done ? undefined : t('Close', 'إغلاق')} onClick={() => sheet.current?.close()}>{done ? t('Done', 'تم') : <X size={20} />}</button></header>
      <BookingFrame slug={slug} bookingId={bookingId} onNews={news => { setDone(news.step === 'booked' || news.step === 'cancelled'); onNews?.(news); }} />
    </dialog>
  );
}

/** What the salesperson sees while the visitor has the calendar in front of them. */
export function BookingProgress({ call }: { call: CallRecord | null }) {
  const { t, language } = useCopy(), name = call?.visitor.name || t('The visitor', 'الزائر');
  const now = call?.picking, booked = now?.step === 'booked' ? now.start || call?.booking?.startsAt || '' : '';
  const time = booked && new Date(booked).toLocaleString(language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const steps: [string, boolean, boolean][] = [
    [t('{name} is choosing a time', '{name} يختار موعدًا', { name }), now?.step === 'choosing', now?.step === 'form' || now?.step === 'booked'],
    [t('{name} is filling in the form', '{name} يكتب بياناته', { name }), now?.step === 'form', now?.step === 'booked'],
    [time ? t('Booked: {time}', 'تم الحجز: {time}', { time }) : t('Booked', 'تم الحجز'), now?.step === 'booked', false],
  ];
  return (
    <section className="slv-show sdk-picking" data-kind="booking" aria-live="polite">
      <span className="slv-eyebrow">{t('The calendar is on their screen', 'التقويم الآن على شاشة الزائر')}</span>
      <ol>{steps.map(([label, on, done], at) => <li key={at} data-state={done ? 'done' : on ? at === 2 ? 'done' : 'now' : 'next'} aria-current={on ? 'step' : undefined}>{[<CalendarDays key="i" size={20} />, <PencilLine key="i" size={20} />, <CalendarCheck key="i" size={20} />][at]}<span>{label}</span></li>)}</ol>
      <p>{!now ? t('It opens on their screen now.', 'يُفتح الآن على شاشته.') : now.step === 'cancelled' ? t('They cancelled the appointment.', 'ألغى الزائر الموعد.') : now.step === 'booked' ? t('It is in your bookings and in the CRM. You can hide the calendar.', 'أُضيف إلى حجوزاتك وإلى إدارة العملاء. يمكنك إخفاء التقويم.') : t('Keep talking. They do everything here, no other page opens.', 'أكمل الحديث. يتم كل شيء هنا دون فتح صفحة أخرى.')}</p>
    </section>
  );
}
