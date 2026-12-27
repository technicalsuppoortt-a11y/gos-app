/**
 * Tells the account which of its pages is open right now, and asks whether someone is free to talk.
 * The random id lives in this page's memory only: nothing is stored on the visitor's device to recognise them, and
 * the server gets the page and how long it has been open, not who is reading it.
 * public/live-button.js does the same on other websites. A change here belongs there too.
 */
import { callBackend, firebaseConfig } from '../../backend/firebase';
import { sessionStorageFallback as sessionStorage } from '../../utils/browserStorage';

const FIRST_MS = 2500, STEP_MS = 5000, EVERY_MS = 45_000, IDLE_MS = 10 * 60_000, QUIET_MS = 30_000;
/** For this visit only: the account uses neither of the two, and the button was here already. */
const OFF = 'gos.live.here.off', SHOWN = 'gos.live.quiet';
const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const;

type Answer = { off?: boolean; list?: boolean; nudge?: boolean; color?: string; free?: boolean };
export type Quiet = { color: string } | null;
export type HereOptions = {
  slug: string; title: string;
  /** Pages on their own domain reach the server by its full address, the way their forms do. */
  endpoint?: string;
  /** Called when the quiet button may show, and with null when nobody is free any more. Without it the page never asks. */
  onQuiet?: (quiet: Quiet) => void;
  /** The person is busy with something else on the page, such as paying. */
  busy?: () => boolean;
};

/** Where a page that is not part of the app reaches the server. Empty on a test machine. */
export const serverAddress = (endpoint?: string) => endpoint || (firebaseConfig.projectId ? `https://us-central1-${firebaseConfig.projectId}.cloudfunctions.net/` : '');
const isTyping = () => Boolean(document.activeElement?.closest('input, textarea, select, [contenteditable="true"]'));

export function watchHere({ slug, title, endpoint, onQuiet, busy = () => false }: HereOptions) {
  const off = `${OFF}.${slug}`, nothing = { did: () => undefined, stop: () => undefined };
  // A page in a frame is a preview or a part of another page, not a visit.
  if (window.self !== window.top || sessionStorage.getItem(off)) return nothing;
  const visitor = Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => byte.toString(16).padStart(2, '0')).join('');
  const opened = Date.now(), unseen = navigator.doNotTrack === '1';
  let active = opened, visible = 0, last = 0, asked = 0, list = false, nudge = false, shown = false, waiting = false, stopped = false;

  async function send(more: object = {}, leaving = false): Promise<Answer> {
    const data = { operation: 'here', slug, visitor, page: window.location.origin + window.location.pathname, seconds: (Date.now() - opened) / 1000, ...(unseen ? { unseen } : { title: title.slice(0, 160) }), ...more };
    const address = endpoint || leaving ? serverAddress(endpoint) : '';
    if (!address) return callBackend<Answer>('publicSalesCall', data);
    const response = await fetch(new URL('/publicSalesCall', address).href, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }), ...(leaving ? { keepalive: true } : { signal: AbortSignal.timeout(15_000) }) });
    return response.ok ? ((await response.json()) as { result: Answer }).result : {};
  }
  const mayShow = () => Boolean(onQuiet) && !stopped && !busy() && !isTyping();
  async function report(ask: boolean) {
    waiting = true;
    last = Date.now();
    if (ask) asked = last;
    try {
      const answer = await send(ask ? { ask } : {});
      if (stopped) return;
      if (answer.off) { sessionStorage.setItem(off, '1'); stop(); return; }
      list = answer.list === true;
      nudge = answer.nudge === true;
      if (!ask) return;
      if (shown && answer.free !== true) { shown = false; onQuiet?.(null); }
      else if (!shown && answer.free === true && mayShow() && !sessionStorage.getItem(SHOWN)) {
        shown = true;
        // Once a visit, whether they press it, close it or leave it alone.
        sessionStorage.setItem(SHOWN, '1');
        onQuiet?.({ color: answer.color ?? '' });
        did('shown');
      }
    } catch { /* The page works the same without us. */ } finally { waiting = false; }
  }
  function did(what: 'shown' | 'pressed' | 'closed') {
    if (what !== 'shown') shown = false;
    void send({ did: what }, what === 'pressed').catch(() => undefined);
  }
  function step() {
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    visible += STEP_MS;
    // Left open and forgotten: it says nothing until somebody moves again.
    if (waiting || now - active > IDLE_MS) return;
    const wants = nudge && !shown && visible >= QUIET_MS && mayShow() && !sessionStorage.getItem(SHOWN);
    if (wants ? now - asked >= EVERY_MS : now - last >= EVERY_MS && (list || shown)) void report(wants || shown);
  }
  const alive = () => { active = Date.now(); };
  const gone = () => { if (list) void send({ gone: true }, true).catch(() => undefined); last = 0; };
  const first = window.setTimeout(() => { if (document.visibilityState === 'visible') void report(false); else list = true; }, FIRST_MS), timer = window.setInterval(step, STEP_MS);
  SIGNS.forEach(sign => window.addEventListener(sign, alive, { passive: true }));
  window.addEventListener('pagehide', gone);
  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(first);
    window.clearInterval(timer);
    SIGNS.forEach(sign => window.removeEventListener(sign, alive));
    window.removeEventListener('pagehide', gone);
  }
  return { did, stop: () => { if (!stopped) gone(); stop(); } };
}
