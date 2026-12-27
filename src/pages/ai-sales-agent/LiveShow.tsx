import { useEffect, useState, type ReactNode } from 'react';
import { DoorOpen, EyeOff, MonitorPlay, Phone, Video } from 'lucide-react';
import { useCopy } from './copy';
import type { PageLook, PublicDesk } from './liveApi';
import { PhoneShow } from './PhoneShow';
import { ShortFilm } from './ShortFilm';

/** What stands under the first screen. It is fetched on its own, so the button never waits for it. `start` is missing while nobody can take a call. */
export default function LiveShow({ desk, look, ai, camera, start, children }: { desk: PublicDesk; look: PageLook; ai: boolean; camera: boolean; start?: () => void; children: ReactNode }) {
  const { t } = useCopy(), [below, setBelow] = useState(false), open = Boolean(start);
  // On a phone the button comes along once the first one is off the screen.
  useEffect(() => {
    const first = document.querySelector('.slw .slv-cta'), last = document.querySelector('.slw-end .slw-go');
    if (!first || !open) { setBelow(false); return; }
    const out = new Map<Element, boolean>(), watch = new IntersectionObserver(rows => { rows.forEach(row => out.set(row.target, row.isIntersecting)); setBelow(![...out.values()].some(Boolean)); });
    watch.observe(first);
    if (last) watch.observe(last);
    return () => watch.disconnect();
  }, [open]);
  const go = start && <button type="button" className="slw-go" onClick={start}>{camera ? <Video size={19} /> : <Phone size={19} />}{t('Talk to us now', 'كلمنا الآن')}</button>;
  const points = [
    [MonitorPlay, t('See it on your own screen', 'شاهده على شاشتك أنت'), t('Prices, pages and offers appear while you talk.', 'تظهر الأسعار والصفحات والعروض أثناء حديثكما.')],
    [EyeOff, t('Stay unseen if you like', 'لا تظهر إن أردت'), t('Come in with sound only, or just write. You can change it at any moment.', 'ادخل بالصوت فقط أو اكتب فقط، ويمكنك تغيير ذلك في أي لحظة.')],
    [DoorOpen, t('Leave whenever you want', 'اخرج متى شئت'), t('One press ends the call. You owe us nothing.', 'ضغطة واحدة تنهي المكالمة، ولا شيء مطلوب منك.')],
  ] as const;
  return (
    <div className="slw-below">
      {look.explainer && <section className="slw-part" data-part="film">
        <header><h2>{t('From your question to an answer', 'من سؤالك إلى الإجابة')}</h2><p>{t('This is all that happens after you press the button.', 'هذا كل ما يحدث بعد أن تضغط الزر.')}</p></header>
        <ShortFilm brand={desk.name} color={desk.color} ai={ai} />
      </section>}
      {look.phone && <section className="slw-part" data-part="phone">
        <PhoneShow desk={desk} look={look} />
        <div className="slw-points"><h2>{t('Your phone is all you need', 'هاتفك هو كل ما تحتاجه')}</h2><ul>{points.map(([Icon, title, text]) => <li key={title}><i aria-hidden="true"><Icon size={22} /></i><b>{title}</b><p>{text}</p></li>)}</ul></div>
      </section>}
      <section className="slw-part slw-end" id="ways">
        {start && <div className="slw-end-call"><h2>{t('Ask your question now', 'اسأل سؤالك الآن')}</h2><p>{ai ? t('Our AI assistant answers. You can ask for a person.', 'يرد عليك مساعدنا الذكي، ويمكنك طلب شخص.') : t('It is free, and you can leave at any time.', 'مجانًا، ويمكنك الخروج في أي وقت.')}</p>{go}</div>}
        {children}
      </section>
      {below && <div className="slw-bar">{go}</div>}
    </div>
  );
}
