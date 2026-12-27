import { useEffect, useState, type ReactNode } from 'react';
import { useCopy } from './copy';
import './live-show.css';

/**
 * The quiet room around everything between the first screen and the call: ringing, choosing another way, goodbye.
 * `lively` is off for accounts, and visitors, that have the plain page.
 */
export function LiveRoom({ lively, part, children }: { lively: boolean; part: 'wait' | 'bye' | 'ask'; children: ReactNode }) {
  if (!lively) return <>{children}</>;
  return <div className="slw slw-room" data-part={part}><div className="slw-air" aria-hidden="true"><i /><i /><i /></div>{children}</div>;
}

const TIP_MS = 6000;
/** Something useful to read while it rings. One line at a time, and it is not read out loud again and again. */
export function WaitingTips() {
  const { t } = useCopy(), [at, setAt] = useState(0);
  const tips = [
    t('You can ask to see prices and pages on your own screen.', 'يمكنك طلب عرض الأسعار والصفحات على شاشتك أنت.'),
    t('You can switch your camera or microphone off at any moment.', 'يمكنك إغلاق الكاميرا أو الميكروفون في أي لحظة.'),
    t('You can also write in the chat during the call.', 'يمكنك أيضًا الكتابة في المحادثة أثناء المكالمة.'),
    t('One press ends the call, whenever you like.', 'ضغطة واحدة تنهي المكالمة متى أردت.'),
  ];
  useEffect(() => { const timer = window.setInterval(() => setAt(now => (now + 1) % 4), TIP_MS); return () => window.clearInterval(timer); }, []);
  return <div className="slw-tips"><p key={at}>{tips[at]}</p><span aria-hidden="true">{tips.map((tip, index) => <i key={tip} data-now={index === at} />)}</span></div>;
}
