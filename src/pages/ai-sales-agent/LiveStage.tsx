import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, MousePointer2, Pause, Play, PlayCircle, Target, UsersRound, Video, Zap } from 'lucide-react';
import { useCopy } from './copy';
import { FilmPicture } from './FilmPicture';
import type { PageLook } from './liveApi';
import { MeetingWindow } from './MeetingWindow';
import { SellerDrawing } from './SellerDrawing';
import { calm, PLAY_FILM, usePageFilm } from './usePageFilm';
import './live-show.css';

/** One round of the five steps when there is no film to follow. */
const ROUND_SECONDS = 12, STEPS = 5;

/** The big line with its last words in colour. */
export function BigLine({ text }: { text: string }) {
  const words = text.trim().split(/\s+/), tail = words.length > 3 ? words.splice(-2).join(' ') : '';
  return <h1 data-long={text.length > 42}>{words.join(' ')}{tail && <> <em>{tail}</em></>}</h1>;
}

/** The second button: it shows the film before anybody has to talk. */
export function SeeHow() {
  const { t } = useCopy();
  return <button type="button" className="slw-demo" onClick={() => window.dispatchEvent(new Event(PLAY_FILM))}><PlayCircle size={20} />{t('Watch how it works', 'شاهد كيف يعمل')}</button>;
}

type LiveStageProps = { look: PageLook; brand: string; logo: string; by: 'person' | 'ai' | 'nobody'; camera: boolean; mic: boolean; still: boolean; header: ReactNode; children: ReactNode };
/**
 * The first screen of the page with movement: what we say, and beside it a meeting with two people, which goes through
 * the five steps of a call. `by`: who answers. `still`: a call is being started, so nothing should move.
 */
export function LiveStage({ look, brand, logo, by, camera, mic, still, header, children }: LiveStageProps) {
  const { t } = useCopy(), film = by === 'ai' || look.film?.kind === 'drawing' ? undefined : look.film, { files, load } = usePageFilm(film);
  const stage = useRef<HTMLDivElement>(null), line = useRef<HTMLOListElement>(null);
  const [plays, setPlays] = useState(() => !calm()), [seen, setSeen] = useState(true), [step, setStep] = useState(0);
  const moving = plays && seen && !still;

  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting && document.visibilityState === 'visible'), { threshold: 0.12 });
    const hidden = () => setSeen(document.visibilityState === 'visible' && box.getBoundingClientRect().bottom > 0);
    watch.observe(box);
    document.addEventListener('visibilitychange', hidden);
    return () => { watch.disconnect(); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  useEffect(() => {
    if (!moving) return;
    let frame = 0, last = performance.now(), at = Number(line.current?.dataset.at ?? 0);
    const tick = (now: number) => {
      at = (at + (now - last) / 1000 / ROUND_SECONDS * STEPS) % STEPS;
      last = now;
      if (line.current) { line.current.dataset.at = String(at); line.current.style.setProperty('--slw-part', String(at % 1)); }
      setStep(Math.floor(at));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving]);

  // With a mouse, the window leans a little towards it.
  useEffect(() => {
    const box = stage.current;
    if (!box || !plays || !window.matchMedia('(hover: hover) and (min-width: 1000px)').matches) return;
    let frame = 0;
    const lean = (event: PointerEvent) => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      box.style.setProperty('--slw-x', String(event.clientX / window.innerWidth - 0.5));
      box.style.setProperty('--slw-y', String(event.clientY / window.innerHeight - 0.5));
    }); };
    box.addEventListener('pointermove', lean);
    return () => { cancelAnimationFrame(frame); box.removeEventListener('pointermove', lean); };
  }, [plays]);

  const steps = [
    t('Press the button', 'اضغط الزر'),
    by === 'ai' ? t('Speak or write, as you like', 'تحدث أو اكتب، كما تحب') : t('Camera on or off, you choose', 'الكاميرا مفتوحة أو مغلقة، كما تحب'),
    by === 'ai' ? t('Our AI assistant answers', 'يرد عليك مساعدنا الذكي') : t('A real person answers', 'يرد عليك شخص حقيقي'),
    t('See the offer while you talk', 'شاهد العرض وأنت تتحدث'),
    t('Then you decide', 'ثم القرار لك'),
  ];
  const reasons = [
    { icon: Zap, title: t('Instant meeting', 'اجتماع فوري'), text: t('From this page to a live talk in one press.', 'من هذه الصفحة إلى محادثة مباشرة بضغطة واحدة.') },
    by === 'ai' ? { icon: UsersRound, title: t('AI and people together', 'ذكاء اصطناعي وبشر معًا'), text: t('Our AI assistant answers. Ask for a person whenever you like.', 'يرد عليك مساعدنا الذكي، ويمكنك طلب شخص متى شئت.') }
      : { icon: UsersRound, title: t('People and AI together', 'بشر وذكاء اصطناعي معًا'), text: t('A person leads the talk, with AI at their side.', 'يقود الحديث شخص حقيقي، وبجانبه الذكاء الاصطناعي.') },
    { icon: Target, title: t('Everything in one call', 'كل شيء في مكالمة واحدة'), text: t('Ask, see the offer, then book or pay.', 'اسأل وشاهد العرض، ثم احجز أو ادفع.') },
  ];
  const kind = look.film?.kind, tag = by === 'ai' ? '' : kind === 'ready' ? t('Example film with an actor', 'فيديو توضيحي مع ممثل') : kind === 'own' ? t('Recorded film', 'فيديو مسجل') : kind === 'drawing' ? '' : t('Example picture', 'صورة توضيحية');
  const picture = files ? <FilmPicture files={files} load={load} moving={moving} /> : kind === 'drawing' ? <SellerDrawing /> : film ? <span /> : null;
  return (
    <div className="slw" ref={stage} data-by={by} data-step={step} data-still={!moving}>
      <div className="slw-back" aria-hidden="true"><i /><i /></div>
      {header}
      <section className="slw-first">
        <div className="slw-say">{children}</div>
        <div className="slw-side">
          {by !== 'nobody' && <div className="slw-flow" aria-hidden="true">
            <div className="slw-card" data-at="ask"><small>{t('Have a question?', 'لديك سؤال؟')}</small><i /><em>{t('Talk now', 'تحدث الآن')}</em><MousePointer2 size={22} className="slw-hand" /></div>
            <svg className="slw-arrow" viewBox="0 0 24 60" width="24" height="60"><path d="M12 2V50M4 42L12 52L20 42" pathLength="1" /></svg>
            <div className="slw-card" data-at="join"><Video size={24} /><b>{t('Join the live meeting', 'انضم إلى الاجتماع المباشر')}</b></div>
            <svg className="slw-arrow" data-bends="true" viewBox="0 0 96 56" width="96" height="56"><path d="M10 2C12 34 40 46 84 36M72 24L86 36L74 50" pathLength="1" /></svg>
          </div>}
          <MeetingWindow brand={brand} logo={logo} by={by} camera={camera} mic={mic} moving={moving} step={step} picture={picture} tag={tag && <>{kind === 'own' && look.film?.name ? <><bdi>{look.film.name}</bdi>{' · '}</> : null}{tag}</>} recorded={kind === 'own' || kind === 'ready'} />
          {by !== 'nobody' && <ol className="slw-steps" ref={line} aria-label={t('How it works', 'كيف يعمل')}>{steps.map((text, at) => <li key={text} data-now={at === step} data-past={at < step}><i aria-hidden="true" /><b aria-hidden="true"><Check size={13} strokeWidth={3.4} /></b><span>{text}</span></li>)}</ol>}
          <div className="slw-note">
            <button type="button" onClick={() => setPlays(now => !now)} aria-label={plays ? t('Stop the movement', 'إيقاف الحركة') : t('Start the movement', 'تشغيل الحركة')}>{plays ? <Pause size={14} /> : <Play size={14} />}</button>
          </div>
        </div>
      </section>
      {by !== 'nobody' && <ul className="slw-reasons">{reasons.map(({ icon: Icon, title, text }) => <li key={title}><i aria-hidden="true"><Icon size={23} /></i><b>{title}</b><p>{text}</p></li>)}</ul>}
    </div>
  );
}
