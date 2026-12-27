import { useEffect, useState } from 'react';
import { adChoice, chooseAds, reportResults, reportTalk, startAds, type CallKeys } from './callTracking';
import { useCopy } from './copy';
import type { PublicDesk } from './liveApi';
import { lastCall } from './saleLink';

const LOOK_MS = 60_000;

/** Asks before anything of Meta or Google is loaded, and reports what the visitor did only after a yes. The call works the same either way. */
export function AdsConsent({ desk, call, talking, hidden }: { desk: PublicDesk; call: CallKeys | null; talking: boolean; hidden: boolean }) {
  const { t } = useCopy(), { id, tracking } = desk;
  const [choice, setChoice] = useState(() => adChoice(id));
  const [asking, setAsking] = useState(false);
  const meta = tracking?.meta, google = tracking?.google, on = choice === true && Boolean(meta || google);
  // A yes from an earlier visit counts from the first moment. A press on the button loads them by itself.
  useEffect(() => { if (adChoice(id) && (meta || google)) startAds({ meta, google }); }, [id, meta, google]);
  useEffect(() => { if (on && talking && call) reportTalk(call, { meta, google }); }, [on, talking, call, meta, google]);
  // Money and bookings often come in while the visitor is on another page, or after the call.
  useEffect(() => {
    if (!on) return;
    const look = () => { const last = lastCall(id); if (last && document.visibilityState === 'visible') void reportResults(last).catch(() => undefined); };
    look();
    const timer = window.setInterval(look, LOOK_MS);
    document.addEventListener('visibilitychange', look);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [on, id, talking]);

  if (hidden || !meta && !google) return null;
  const choose = (yes: boolean) => { chooseAds(id, { meta, google }, yes); setChoice(yes); setAsking(false); };
  const tools = [meta && 'Meta', google && 'Google'].filter(Boolean).join(t(' and ', ' و'));
  if (choice !== null && !asking) return (
    <p className="slv-ads-line">{choice ? t('You allowed ad measurement.', 'سمحت بقياس الإعلانات.') : t('Ad measurement is off.', 'قياس الإعلانات متوقف.')} <button type="button" onClick={() => setAsking(true)}>{t('Change', 'تغيير')}</button></p>
  );
  return (
    <section className="slv-ads" aria-label={t('Ad measurement', 'قياس الإعلانات')}>
      <div>
        <b>{t('May we measure our ads with {tools}?', 'هل تسمح لنا بقياس إعلاناتنا عبر {tools}؟', { tools })}</b>
        <p>{t('With your yes, they place cookies and see that you opened this page, talked to us, booked or paid. We never send them your name, your number or anything you say. The call works the same either way.', 'إذا وافقت، سيضعون ملفات تعريف ارتباط ويعرفون أنك فتحت هذه الصفحة أو تحدثت معنا أو حجزت أو دفعت. لا نرسل لهم أبدًا اسمك أو رقمك أو أي شيء تقوله. المكالمة تعمل بنفس الطريقة في الحالتين.')}</p>
      </div>
      <div className="slv-ads-buttons"><button type="button" onClick={() => choose(false)}>{t('No', 'لا')}</button><button type="button" onClick={() => choose(true)}>{t('Yes', 'نعم')}</button></div>
    </section>
  );
}
