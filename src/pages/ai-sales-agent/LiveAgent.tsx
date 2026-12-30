import { useEffect, useState } from 'react';
import { ChevronDown, Loader2, MessageCircle, Mic, MicOff, PhoneOff, RefreshCw, Sparkles, UserRound, X } from 'lucide-react';
import { AgentFace, moves } from './AgentFace';
import type { AgentPhase, TalkLine } from './agentVoice';
import { CallChat } from './CallChat';
import type { ChatMessage } from './callStore';
import { useCopy, type Copy } from './copy';
import { clock } from './format';
import type { PublicDesk, Visitor } from './liveApi';
import { ContactFields } from './LiveOptions';
import { RecordMark, RecordNotice, RecordQuestion } from './RecordQuestion';
import { BookingFrame } from './BookingFrame';
import { isShowing, SharedView } from './SharedView';
import { refusalText, type VisitorCall } from './useVisitorCall';
import { COMPANY } from './voiceLine';

/** The button that starts a call with the AI assistant. It says who answers and what happens to the words before anyone presses it. */
export function AgentStart({ call, desk, contact, onContact, quiet }: { call: VisitorCall; desk: PublicDesk; contact: Visitor; onContact: (next: Visitor) => void; quiet?: boolean }) {
  const { t } = useCopy();
  if (!desk.agent) return null;
  const asking = call.stage === 'asking', known = Boolean(call.call);
  return (
    <form className="slv-agent-start" onSubmit={event => { event.preventDefault(); void call.startAgent(contact); }}>
      {desk.contact === 'required' && !known && <ContactFields value={contact} onChange={onContact} required />}
      <RecordNotice desk={desk} recording={desk.agent.recording} />
      <button type="submit" className={quiet ? 'slv-cta slv-cta-quiet' : 'slv-cta'} disabled={asking || Boolean(call.back)}>
        <b>{t('Talk to {name} now', 'تحدث مع {name} الآن', { name: desk.agent.name })}</b>
        <span>{asking ? <Loader2 size={17} className="sac-spin" /> : <Sparkles size={17} />}{asking ? t('Press Allow to use your microphone', 'اضغط سماح لاستخدام الميكروفون') : t('AI assistant, by voice', 'مساعد ذكاء اصطناعي بالصوت')}</span>
      </button>
      {call.refused && <p className="sac-error" role="alert">{refusalText(call.refused, t)}</p>}
      <p className="slv-small">{t('You will talk to an AI, not a person. {company} turns the voice into text, and the text is saved with your call.', 'ستتحدث مع ذكاء اصطناعي وليس شخصًا. تحوّل {company} الصوت إلى نص، ويُحفظ النص مع مكالمتك.', { company: COMPANY[desk.agent.voice ?? 'google'] })}</p>
    </form>
  );
}

export const agentStatus = (phase: AgentPhase, t: Copy) => ({
  connecting: t('Connecting…', 'جارٍ الاتصال…'), listening: t('Listening', 'يستمع إليك'), speaking: t('Speaking', 'يتحدث'),
  reconnecting: t('Reconnecting…', 'جارٍ إعادة الاتصال…'), failed: t('The AI did not answer', 'لم يرد المساعد'),
}[phase]);

/** What was said, in the shape the chat draws. */
export const talkAsChat = (talk: TalkLine[]): ChatMessage[] => talk.map((line, index) => ({ id: String(index), from: line.from === 'agent' ? 'host' : 'guest', text: line.text, at: 0 }));

/** The visitor's call with the AI assistant: its face and last words on top, and what it shows, or the text, below. */
export function LiveAgent({ call, desk, recorded, onMinimise }: { call: VisitorCall; desk: PublicDesk; /** This browser records the call now. */ recorded: false | true | 'video'; onMinimise: () => void }) {
  const { t } = useCopy();
  const { local, live, voice, talk, agentPhase: phase, since } = call;
  const { mic } = call.devices;
  const hasMic = Boolean(local?.getAudioTracks().length);
  const [textOpen, setTextOpen] = useState(!hasMic);
  const [seconds, setSeconds] = useState(0);
  const [asked, setAsked] = useState(false);
  const [calling, setCalling] = useState(false);
  const name = live.hostName || desk.name, showing = isShowing(live.show), last = talk.at(-1), failed = phase === 'failed';
  useEffect(() => { const timer = window.setInterval(() => setSeconds((Date.now() - since) / 1000), 1000); return () => window.clearInterval(timer); }, [since]);
  // Something new on the screen comes before the text. Without a microphone the text stays, below it.
  const booking = live.show.kind === 'booking' && live.show.slug, shown = `${live.show.id ?? ''}${live.show.url ?? ''}${live.show.slug ?? ''}`;
  useEffect(() => { if (shown && hasMic) setTextOpen(false); }, [shown, hasMic]);
  const person = async () => { setCalling(true); try { await voice?.person(); } finally { setCalling(false); } };
  const ringing = live.handoff === 'calling';
  return (
    <section className="slv-call slv-agent" data-split={showing || textOpen} data-booking={Boolean(booking)} aria-label={t('Call with the AI assistant', 'مكالمة مع المساعد الذكي')}>
      <div className="slv-video">
        <div className="slv-cover" data-face={moves(desk.agent?.face)}>
          <AgentFace look={desk.agent?.face} voice={voice} phase={phase} name={name} filmed={live.recordAi === 'film'} />
          <p className="slv-agent-now" role="status">{agentStatus(phase, t)}</p>
          {last && !textOpen && <p className="slv-caption" data-mine={last.from === 'guest'} dir="auto">{last.text.length > 180 ? `… ${last.text.slice(-170)}` : last.text}</p>}
          {failed && <button type="button" className="sac-secondary" onClick={() => voice?.again()}><RefreshCw size={16} />{t('Try again', 'حاول مرة أخرى')}</button>}
        </div>
        <header>
          <button type="button" className="slv-minimise" aria-label={t('Back to the page', 'العودة إلى الصفحة')} onClick={onMinimise}><ChevronDown size={18} /></button>
          <b><bdi>{name}</bdi></b>
          <span className="slv-ai-tag"><Sparkles size={13} />{t('AI assistant', 'مساعد ذكي')}</span>
          <span dir="ltr">{clock(seconds)}</span>
        </header>
        <div className="slv-notes"><RecordMark call={call} recorded={recorded} /></div>
        <RecordQuestion call={call} desk={desk} />
        <div className="slv-person" role="status">
          {ringing ? <span><Loader2 size={16} className="sac-spin" />{t('Asking a person to join. Keep talking meanwhile.', 'نطلب من شخص الانضمام. أكمل حديثك الآن.')}</span>
            : <>
              {live.handoff === 'nobody' && !calling && <span>{t('Nobody can join right now.', 'لا يستطيع أحد الانضمام الآن.')}</span>}
              {/* This way out stays on the screen the whole call, whatever is shown and also when the voice is gone. */}
              <button type="button" disabled={calling || phase === 'connecting'} onClick={() => void person()}>{calling ? <Loader2 size={16} className="sac-spin" /> : <UserRound size={16} />}{live.handoff === 'nobody' ? t('Ask again', 'اطلب مرة أخرى') : t('Talk to a person', 'تحدث مع شخص')}</button>
            </>}
        </div>
        <div className="slv-controls">
          {hasMic && <button type="button" aria-pressed={!mic} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => void call.turn('mic', !mic)}>{mic ? <Mic size={20} /> : <MicOff size={20} />}</button>}
          <button type="button" aria-pressed={textOpen} aria-label={t('Text', 'النص')} onClick={() => setTextOpen(open => !open)}><MessageCircle size={20} /></button>
          <button type="button" className="slv-hang" aria-label={t('End call', 'إنهاء المكالمة')} onClick={() => setAsked(true)}><PhoneOff size={20} /></button>
        </div>
        {asked && <div className="slv-ask" role="alertdialog" aria-label={t('End the call?', 'إنهاء المكالمة؟')}>
          <b>{t('End the call?', 'إنهاء المكالمة؟')}</b>
          <button type="button" className="slv-hang" autoFocus onClick={call.end}>{t('End call', 'إنهاء المكالمة')}</button>
          <button type="button" onClick={() => setAsked(false)}>{t('Stay', 'البقاء')}</button>
        </div>}
      </div>
      {(showing || textOpen) && <div className="slv-panel">
        {showing && (booking || !textOpen || !hasMic) && <div className="slv-kept" hidden={textOpen && hasMic}><SharedView show={live.show} hostName={name} booking={booking && <BookingFrame key={booking} slug={booking} visitor={live.show.visitor} onNews={call.onBooking} />} /></div>}
        {textOpen && <div className="slv-chat-wrap">
          <button type="button" className="slv-close" aria-label={t('Close the text', 'إغلاق النص')} onClick={() => setTextOpen(false)}><X size={18} /></button>
          <CallChat messages={talkAsChat(talk)} me="guest" otherName={name} onSend={async text => voice?.write(text)} autoFocus={!hasMic} />
        </div>}
      </div>}
    </section>
  );
}
