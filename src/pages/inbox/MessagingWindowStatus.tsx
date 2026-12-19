import { useEffect, useState } from 'react';
import { Clock3, LayoutTemplate, MessageCircleQuestionMark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDisplayMessage, translateText, useUILanguage } from '../../i18n/display';
import { lastCustomerMessageAt, metaMessagingWindow } from '../../../functions/meta-messaging-window.js';
import type { Conversation } from './inboxData';

const MINUTE = 60_000;
const WINDOW_MINUTES = 24 * 60;
/** The remaining time turns amber in the last two hours. */
const ENDING_SOON_MINUTES = 120;

/** "23 hr 40 min" or "5 days 3 hr", with the right Arabic plurals and the same digits as the other inbox times. */
function formatRemaining(totalMinutes: number, language: string): string {
  const arabic = language.startsWith('ar');
  const unit = (value: number, name: 'day' | 'hour' | 'minute') =>
    new Intl.NumberFormat(arabic ? 'ar-EG' : language, { style: 'unit', unit: name, unitDisplay: arabic ? 'long' : 'short' }).format(value);
  const days = totalMinutes > WINDOW_MINUTES ? Math.floor(totalMinutes / WINDOW_MINUTES) : 0;
  const hours = Math.floor((totalMinutes - days * WINDOW_MINUTES) / 60);
  const minutes = totalMinutes % 60;
  const parts = [
    days > 0 && unit(days, 'day'),
    hours > 0 && unit(hours, 'hour'),
    days === 0 && (minutes > 0 || hours === 0) && unit(minutes, 'minute'),
  ].filter(Boolean);
  return parts.join(arabic ? ' و' : ' ');
}

export function MessagingWindowStatus({ conversation, demo }: { conversation: Conversation; demo: boolean }) {
  const language = useUILanguage();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const status = metaMessagingWindow(conversation.channel, lastCustomerMessageAt(conversation, conversation.messages), now, conversation.humanAgent);
  if (!status.restricted || demo) return null;

  if (status.allowed && status.expiresAt) {
    const minutesLeft = Math.max(1, Math.ceil((status.expiresAt - now) / MINUTE));
    const humanAgent = status.state === 'human_agent';
    const endingSoon = minutesLeft <= ENDING_SOON_MINUTES;
    return (
      <div
        role="status"
        title={translateText(humanAgent
          ? "Meta lets a team member reply for 7 days after the customer's last message. AI replies stop after 24 hours."
          : "Meta allows replies for 24 hours after the customer's last message.")}
        className="flex shrink-0 items-center gap-2 px-4 pb-2 text-[12px] text-slate-500 dark:text-[#c7d0ec]"
      >
        <Clock3 size={14} className={`shrink-0 ${endingSoon ? 'text-amber-500' : 'text-purple-500 dark:text-purple-300'}`} aria-hidden="true" />
        <span className={endingSoon ? 'font-semibold text-amber-700 dark:text-amber-300' : 'font-medium'}>
          {formatDisplayMessage(humanAgent ? '{{0}} left for a team member to reply' : '{{0}} left to reply', formatRemaining(minutesLeft, language))}
        </span>
        <span className="ms-auto h-1 w-20 shrink-0 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden="true">
          <span
            className={`block h-full rounded-full ${endingSoon ? 'bg-amber-400' : 'bg-[#7C3AED]'}`}
            style={{ width: `${Math.min(100, (minutesLeft / (humanAgent ? 7 * WINDOW_MINUTES : WINDOW_MINUTES)) * 100)}%` }}
          />
        </span>
      </div>
    );
  }

  const closed = status.state === 'closed';
  const whatsapp = conversation.channel === 'whatsapp';
  const Icon = closed ? Clock3 : MessageCircleQuestionMark;
  const reason = closed
    ? conversation.humanAgent
      ? "More than 7 days have passed since the customer's last message."
      : "More than 24 hours have passed since the customer's last message."
    : "We couldn't confirm when the customer last wrote.";
  const nextStep = whatsapp
    ? 'Send an approved template, or wait for a new message.'
    : 'You can reply again as soon as they send a new message.';
  return (
    <div role="status" className="mx-4 mb-3 flex shrink-0 flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 dark:border-white/10 dark:bg-white/[0.04]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300" aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="min-w-[180px] flex-1">
        <p className="text-[13px] font-semibold text-slate-900 dark:text-[#f6f7ff]">
          {translateText(closed ? 'Reply window closed' : 'Reply window not confirmed')}
        </p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500 dark:text-[#c7d0ec]">
          {translateText(reason)} {translateText(nextStep)}
        </p>
      </div>
      {whatsapp && (
        <Link
          to="/dashboard/automation?tab=campaigns&action=new"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3 text-[12px] font-semibold text-white transition hover:bg-[#6D28D9]"
        >
          <LayoutTemplate size={14} aria-hidden="true" />
          {translateText('Choose a template')}
        </Link>
      )}
    </div>
  );
}
