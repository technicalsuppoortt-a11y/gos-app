import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, MessageCircle, Mic, Monitor, PhoneOff, Smartphone, Sparkles, UserRound, Video } from 'lucide-react';
import { localeDirection } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import type { Shown } from './callStore';
import { CopyLanguage, useCopy } from './copy';
import type { DeskSettings } from './desk';
import { brandStyle } from './format';
import { AgentFace, moves } from './AgentFace';
import { lookOf } from './FacePicker';
import { agentStatus } from './LiveAgent';
import { SellerDrawing } from './SellerDrawing';
import { SharedView } from './SharedView';
import './live.css';
import './live-show.css';

const SIZES = { phone: { width: 390, height: 720, most: 570 }, computer: { width: 1280, height: 740, most: 570 } };
export type AgentTalk = { name: string; opening: string; questions: { q: string; a: string }[] };
type ScreenProps = { desk: DeskSettings; language: Language; show?: Shown; /** The call with the AI assistant instead of a person. */ talk?: AgentTalk };

/** The visitor's screen at its real size inside a small window, on a phone or on a computer. */
export function VisitorScreen(props: ScreenProps) {
  const { t } = useCopy(), [size, setSize] = useState<keyof typeof SIZES>('phone');
  return (
    <div className="sdk-screen">
      <div className="sdk-screen-sizes" role="group" aria-label={t('Screen', 'الشاشة')}>
        <button type="button" aria-pressed={size === 'phone'} onClick={() => setSize('phone')}><Smartphone size={16} />{t('Phone', 'الهاتف')}</button>
        <button type="button" aria-pressed={size === 'computer'} onClick={() => setSize('computer')}><Monitor size={16} />{t('Computer', 'الكمبيوتر')}</button>
      </div>
      <SmallPage size={size} language={props.language}><CopyLanguage value={props.language}><CallPicture {...props} /></CopyLanguage></SmallPage>
    </div>
  );
}

/** A page of its own, so every rule for narrow and wide screens counts here exactly as it does for the visitor. It wears the style sheets of this page. */
function SmallPage({ size, language, children }: { size: keyof typeof SIZES; language: Language; children: ReactNode }) {
  const { t } = useCopy(), box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null);
  const [room, setRoom] = useState(0), [body, setBody] = useState<HTMLElement | null>(null);
  const { width, height, most } = SIZES[size], scale = Math.min(1, room / width, most / height);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const dress = async () => {
    const page = frame.current?.contentDocument;
    if (!page) return;
    const sheets = [...document.querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')].map(sheet => page.importNode(sheet, true));
    const arriving = sheets.filter(sheet => sheet.tagName === 'LINK').map(sheet => new Promise(done => { sheet.addEventListener('load', done); sheet.addEventListener('error', done); }));
    page.head.append(...sheets);
    await Promise.all(arriving);
    setBody(page.body);
  };
  useEffect(() => { if (body) Object.assign(body.ownerDocument.documentElement, { lang: language, dir: localeDirection(language) }); }, [body, language]);
  return (
    <div className="sdk-screen-box" ref={box} data-size={size} style={{ height: Math.round(height * scale) }}>
      <iframe ref={frame} title={t('What the customer sees', 'ما يراه العميل')} tabIndex={-1} srcDoc="<!doctype html><html><head></head><body></body></html>" onLoad={() => void dress()} style={{ width, height, marginInlineStart: -width / 2, transform: `scale(${scale})` }} />
      {body && createPortal(children, body)}
    </div>
  );
}

/** A still picture of the call: the same parts as the real one, without a camera, and nothing in it can be pressed. */
function CallPicture({ desk, language, show, talk }: ScreenProps) {
  const { t } = useCopy(), name = talk?.name || desk.name;
  return (
    <main className="sac-full slv" lang={language} dir={localeDirection(language)} style={brandStyle(desk.color) as CSSProperties} onClickCapture={event => { event.preventDefault(); event.stopPropagation(); }}>
      <section className={talk ? 'slv-call slv-agent' : 'slv-call'} data-split="true">
        <div className="slv-video" data-live={!talk}>
          {talk ? <div className="slv-cover" data-face={moves(lookOf(desk.agent.face))}><AgentFace still look={lookOf(desk.agent.face)} voice={null} phase="speaking" name={name || 'AI'} /><p className="slv-agent-now">{agentStatus('speaking', t)}</p>{talk.opening && <p className="slv-caption" dir="auto">{talk.opening}</p>}</div>
            : <div className="slv-cover sdk-screen-seller"><SellerDrawing /></div>}
          <header>
            <button type="button" className="slv-minimise"><ChevronDown size={18} /></button>
            {name && <b><bdi>{name}</bdi></b>}
            {talk && <span className="slv-ai-tag"><Sparkles size={13} />{t('AI assistant', 'مساعد ذكي')}</span>}
            <span data-live={!talk} dir="ltr">1:24</span>
          </header>
          {talk && <div className="slv-person"><button type="button"><UserRound size={16} />{t('Talk to a person', 'تحدث مع شخص')}</button></div>}
          <div className="slv-controls"><button type="button"><Mic size={20} /></button>{!talk && <button type="button"><Video size={20} /></button>}<button type="button"><MessageCircle size={20} /></button><button type="button" className="slv-hang"><PhoneOff size={20} /></button></div>
        </div>
        <div className="slv-panel">
          {talk ? <div className="slv-messages">{talk.opening && <p dir="auto">{talk.opening}</p>}{talk.questions.map(row => <SaidPair key={row.q} {...row} />)}</div> : show && <SharedView show={show} screen={null} hostName={name} />}
        </div>
      </section>
    </main>
  );
}
const SaidPair = ({ q, a }: { q: string; a: string }) => <><p data-mine="true" dir="auto">{q}</p><p dir="auto">{a}</p></>;
