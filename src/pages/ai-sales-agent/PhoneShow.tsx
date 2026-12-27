import { useEffect, useRef, useState } from 'react';
import { Check, Languages, MessageCircle, Mic, PhoneOff, Video } from 'lucide-react';
import { useCopy } from './copy';
import { FilmPicture } from './FilmPicture';
import type { PageFilm, PageLook, PublicDesk } from './liveApi';
import { SellerDrawing } from './SellerDrawing';
import { calm, usePageFilm } from './usePageFilm';

const READY: PageFilm = { kind: 'ready', url: '', poster: '', wide: false, seconds: 0, name: '' };

/** A phone with depth, made of plain layers. It turns as the page scrolls and with the mouse, and what stands around it comes forward one by one. */
export function PhoneShow({ desk, look }: { desk: PublicDesk; look: PageLook }) {
  const { t, language } = useCopy(), scene = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), [seen, setSeen] = useState(false);
  const drawn = look.film?.kind === 'drawing', { files, load } = usePageFilm(drawn ? undefined : look.film ?? READY, near || seen);
  useEffect(() => {
    const box = scene.current;
    if (!box) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0, shown = false;
    const turn = () => {
      frame = 0;
      const { top, height } = box.getBoundingClientRect(), way = (top + height / 2) / window.innerHeight - 0.5;
      box.style.setProperty('--slw-turn', String(Math.max(-1, Math.min(1, way * 1.5))));
    };
    const moved = () => { if (shown && !frame) frame = requestAnimationFrame(turn); };
    const lean = (event: PointerEvent) => { if (event.pointerType === 'mouse') box.style.setProperty('--slw-x', String(event.clientX / window.innerWidth - 0.5)); };
    const watch = new IntersectionObserver(([entry]) => { shown = entry.isIntersecting; setSeen(shown); box.dataset.seen = String(shown); if (entry.intersectionRatio > 0.3 || still) setNear(true); }, { threshold: [0, 0.32] });
    watch.observe(box);
    if (!still) { window.addEventListener('scroll', moved, { passive: true }); box.addEventListener('pointermove', lean); }
    return () => { cancelAnimationFrame(frame); watch.disconnect(); window.removeEventListener('scroll', moved); box.removeEventListener('pointermove', lean); };
  }, []);
  const [mine, original] = [t('Yes, you can pay in two parts.', 'نعم، يمكنك الدفع على دفعتين.'), language === 'ar' ? 'Yes, you can pay in two parts.' : 'نعم، يمكنك الدفع على دفعتين.'];
  return (
    <div className="slw-scene" ref={scene} data-near={near} aria-hidden="true">
      <div className="slw-phone">
        {Array.from({ length: 9 }, (_, layer) => <i key={layer} className="slw-edge" style={{ transform: `translateZ(${-2 * (layer + 1)}px)` }} />)}
        <div className="slw-glass">
          {files ? <FilmPicture files={files} load={load} moving={seen && !calm()} /> : drawn && <SellerDrawing />}
          <span className="slw-glass-name"><i />{desk.name}</span>
          <div className="slw-glass-keys"><b><Mic size={17} /></b><b><Video size={17} /></b><b data-end="true"><PhoneOff size={17} /></b></div>
        </div>
        <div className="slw-float" data-at="offer"><b>{t('Your offer', 'عرضك')}</b>{[t('What you need', 'ما تحتاجه'), t('One clear price', 'سعر واحد واضح')].map(line => <span key={line}><Check size={15} />{line}</span>)}<em>{t('Pay now', 'ادفع الآن')}</em></div>
        <div className="slw-float" data-at="chat"><MessageCircle size={17} /><p dir="auto">{t('Can you show me the second one?', 'هل يمكنك أن تعرض لي الثاني؟')}</p></div>
        {desk.translate && <div className="slw-float" data-at="words"><Languages size={17} /><p><span dir="auto">{mine}</span><small dir="auto">{original}</small></p></div>}
        <div className="slw-float" data-at="you"><Video size={20} /><span>{t('You', 'أنت')}</span></div>
      </div>
    </div>
  );
}
