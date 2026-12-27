import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useCopy, type Copy } from './copy';
import { clock } from './format';
import { drawFilm, FILM_SECONDS, loadFaces, STILL_AT, type FilmColors, type FilmWords } from './filmPictures';
import { calm, PLAY_FILM } from './usePageFilm';

const FONT = "'DM Sans', Inter, system-ui, 'Noto Sans Arabic', sans-serif";
/** Everything the film says, in the language of the page. `ai`: the assistant answers first on this account. */
export const filmWords = (t: Copy, language: string, brand: string, ai = false): FilmWords => ({
  rtl: language === 'ar', font: FONT, brand, ai,
  scenes: [
    { title: t('You like it, but you have a question', 'أعجبك العرض، لكن لديك سؤال'), text: t('Every page answers some questions. Never all of yours.', 'كل صفحة تجيب عن بعض الأسئلة، لكن ليس عن كل أسئلتك.') },
    { title: t('A form means waiting', 'النموذج يعني الانتظار'), text: t('You write your question, send it, and hope for an answer.', 'تكتب سؤالك وترسله، ثم تنتظر الرد.') },
    { title: t('Here you press one button', 'هنا تضغط زرًا واحدًا'), text: ai ? t('You speak or write, as you like.', 'تتحدث أو تكتب، كما تحب.') : t('You choose if your camera and microphone are on.', 'أنت تختار فتح الكاميرا والميكروفون أو إغلاقهما.') },
    { title: ai ? t('You get your answer right away', 'تحصل على إجابتك فورًا') : t('A person answers and shows you', 'يرد عليك شخص ويعرض لك'), text: t('Ask what you like. The offer appears on your own screen.', 'اسأل ما تريد، ويظهر العرض على شاشتك أنت.') },
    { title: t('Then you decide', 'ثم القرار لك'), text: t('No signup and nothing to install.', 'بدون تسجيل وبدون تثبيت أي شيء.') },
  ],
  questions: [t('Does this suit me?', 'هل يناسبني هذا؟'), t('What does it cost in total?', 'كم التكلفة بالكامل؟'), t('When can we start?', 'متى يمكننا البدء؟')],
  form: [t('Your name', 'اسمك'), t('Your email', 'بريدك الإلكتروني'), t('Your question', 'سؤالك')], send: t('Send', 'إرسال'),
  days: [t('Monday', 'الاثنين'), t('Tuesday', 'الثلاثاء'), t('Wednesday', 'الأربعاء')],
  button: t('Talk to us now', 'كلمنا الآن'), ringing: ai ? t('Connecting…', 'جارٍ الاتصال…') : t('Ringing the sales team', 'جارٍ الاتصال بفريق المبيعات'), camera: ai ? t('Camera off', 'الكاميرا مغلقة') : t('Camera on', 'الكاميرا مفتوحة'), sound: t('Microphone on', 'الميكروفون مفتوح'),
  ask: t('Which one is right for me?', 'أيهما أنسب لي؟'), reply: t('Let me show you both', 'دعني أعرض لك الاثنين'),
  offer: t('Your offer', 'عرضك'), lines: [t('What you need', 'ما تحتاجه'), t('One clear price', 'سعر واحد واضح'), t('Start when you like', 'ابدأ وقتما تحب')], pay: t('Pay now', 'ادفع الآن'),
  choices: [t('Start today', 'ابدأ اليوم'), t('Pick another time', 'اختر وقتًا آخر'), t('Think about it first', 'فكر في الأمر أولًا')],
});
/** The film in the account's own colour. A pale colour gets our violet instead, because its white letters could not be read. */
export function filmColors(color: string): FilmColors {
  const [red, green, blue] = /^#[0-9a-f]{6}$/i.test(color) ? [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)) : [105, 18, 211];
  if (0.2126 * red + 0.7152 * green + 0.0722 * blue > 165 || color.toUpperCase() === '#7C3AED') return filmColors('');
  const shade = (to: number, part: number) => `#${[red, green, blue].map(value => Math.round(value + (to - value) * part).toString(16).padStart(2, '0')).join('')}`;
  return { accent: shade(0, 0), deep: shade(14, 0.62), pale: shade(255, 0.62) };
}

/** Plays the short film. Nothing moves until they press play, and they can jump to any moment. */
export function ShortFilm({ brand, color, ai }: { brand: string; color: string; ai: boolean }) {
  const { t, language } = useCopy();
  const sheet = useRef<HTMLCanvasElement>(null), at = useRef(STILL_AT), sharpest = useRef(2), fit = useRef<() => void>(() => undefined);
  const [state, setState] = useState<'still' | 'playing' | 'paused' | 'over'>('still'), [second, setSecond] = useState(0);
  const words = useMemo(() => filmWords(t, language, brand, ai), [t, language, brand, ai]), colors = useMemo(() => filmColors(color), [color]);
  const paint = useCallback(() => { const canvas = sheet.current, ctx = canvas?.getContext('2d'); if (canvas && ctx) drawFilm(ctx, canvas.width, canvas.height, at.current, words, colors); }, [words, colors]);

  useEffect(() => {
    const canvas = sheet.current;
    if (!canvas) return;
    fit.current = () => { const sharp = Math.min(sharpest.current, window.devicePixelRatio || 1); canvas.width = Math.round(canvas.clientWidth * sharp); canvas.height = Math.round(canvas.clientHeight * sharp); paint(); };
    const watch = new ResizeObserver(() => fit.current());
    watch.observe(canvas);
    // The letters may arrive after the first picture.
    void document.fonts?.ready.then(paint);
    void loadFaces().then(paint).catch(() => undefined);
    return () => watch.disconnect();
  }, [paint]);
  useEffect(() => {
    if (state !== 'playing') return;
    let frame = 0, last = performance.now(), slow = 0;
    const tick = (now: number) => {
      // A phone that can't keep up gets a softer picture instead of a jerky one.
      slow = now - last > 42 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 8 && sharpest.current > 1) { slow = 0; sharpest.current = sharpest.current > 1.5 ? 1.4 : 1; fit.current(); }
      at.current = Math.min(FILM_SECONDS, at.current + Math.min(0.25, (now - last) / 1000));
      last = now;
      paint();
      setSecond(Math.floor(at.current));
      if (at.current >= FILM_SECONDS) { setState('over'); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const away = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) setState('paused'); });
    if (sheet.current) away.observe(sheet.current);
    return () => { cancelAnimationFrame(frame); away.disconnect(); };
  }, [state, paint]);

  // The button on the first screen brings them here. It plays once it is really in front of them.
  useEffect(() => {
    let watch: IntersectionObserver | null = null;
    const come = () => {
      const canvas = sheet.current;
      if (!canvas) return;
      canvas.scrollIntoView({ block: 'center', behavior: calm() ? 'instant' : 'smooth' });
      watch?.disconnect();
      watch = new IntersectionObserver(([entry]) => { if (entry.intersectionRatio < 0.6) return; watch?.disconnect(); at.current = 0; setSecond(0); setState('playing'); }, { threshold: 0.6 });
      watch.observe(canvas);
    };
    window.addEventListener(PLAY_FILM, come);
    return () => { watch?.disconnect(); window.removeEventListener(PLAY_FILM, come); };
  }, []);

  const jump = (to: number) => { at.current = to; setSecond(Math.floor(to)); paint(); };
  const play = () => { if (state === 'playing') { setState('paused'); return; } if (state !== 'paused') jump(0); setState('playing'); };
  const label = state === 'playing' ? t('Pause', 'إيقاف مؤقت') : state === 'over' ? t('Play again', 'تشغيل من جديد') : t('Play the film', 'تشغيل الفيديو');
  return (
    <figure className="slw-short" data-state={state}>
      <div className="slw-short-screen">
        <canvas ref={sheet} aria-hidden="true" onClick={play} />
        {state !== 'playing' && <button type="button" className="slw-play" onClick={play}><i aria-hidden="true">{state === 'over' ? <RotateCcw size={26} /> : <Play size={28} fill="currentColor" />}</i><span>{state === 'still' ? t('See how it works in 40 seconds', 'شاهد كيف يعمل في 40 ثانية') : label}</span></button>}
      </div>
      {state !== 'still' && <div className="slw-short-bar">
        <button type="button" onClick={play} aria-label={label}>{state === 'playing' ? <Pause size={18} /> : state === 'over' ? <RotateCcw size={18} /> : <Play size={18} />}</button>
        <input type="range" min={0} max={FILM_SECONDS} step={0.1} value={at.current} aria-label={t('Place in the film', 'الموضع في الفيديو')} aria-valuetext={clock(second)} onChange={event => { jump(Number(event.target.value)); if (state === 'over') setState('paused'); }} />
        <span dir="ltr">{clock(second)} / {clock(FILM_SECONDS)}</span>
      </div>}
      {/* The same story for people who can't see the film. */}
      <figcaption className="slw-only-read">{words.scenes.map(scene => `${scene.title}. ${scene.text}`).join(' ')}</figcaption>
    </figure>
  );
}
