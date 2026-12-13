import { useEffect, useState } from 'react';
import { Clock, ShieldCheck, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { translateText } from '../../i18n/display';
import { lastCustomerMessageAt, metaMessagingWindow } from '../../../functions/meta-messaging-window.js';
import type { Conversation } from './inboxData';

export function MessagingWindowStatus({ conversation, demo }: { conversation: Conversation; demo: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const status = metaMessagingWindow(conversation.channel, lastCustomerMessageAt(conversation, conversation.messages), now);
  if (!status.restricted || demo) return null;
  const title = status.state === 'open' ? '24-hour window open' : status.state === 'closed' ? '24-hour window closed' : 'Messaging window unverified';
  const reason = status.state === 'open' ? 'Standard replies are available within this window.' : conversation.channel === 'whatsapp'
    ? 'Free-text messaging is unavailable outside a verified 24-hour window. Use an approved WhatsApp template or wait for a new customer message.'
    : 'Free-text messaging is unavailable outside a verified 24-hour window. Wait for a new customer message.';
  return <div className={`mx-4 mb-2 rounded-lg border px-3 py-2 text-xs ${status.allowed ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'}`} role="status">
    <div className="flex flex-wrap items-center gap-2 font-semibold">
      {status.allowed ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
      <span>{translateText(title)}</span>
      {status.allowed && status.expiresAt && <span className="inline-flex items-center gap-1 font-normal"><Clock size={12} />{Math.max(0, Math.ceil((status.expiresAt - now) / 60000))} {translateText('minutes remaining')}</span>}
    </div>
    <p className="mt-1 leading-relaxed">{translateText(reason)}</p>
    <p className="mt-1">{translateText('Message Tag')}: {translateText('None — standard reply')}</p>
    {!status.allowed && conversation.channel === 'whatsapp' && <Link className="mt-1 inline-block font-semibold underline" to="/dashboard/automation?tab=campaigns&action=new">{translateText('Choose an approved WhatsApp template')}</Link>}
  </div>;
}
