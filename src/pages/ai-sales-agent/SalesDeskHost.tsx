import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { thisDevice } from './alerts';
import { CallRoom } from './CallRoom';
import { useCopy } from './copy';
import { closeRoom, followDesk, me, myCall, reopenRoom, ringingForMe, useDesk, watchDeskCall, writeMail, type CallRecord } from './desk';
import { answerError, visitorName } from './deskText';
import { FollowUp } from './FollowUp';
import { IncomingCall } from './IncomingCall';
import { ResultForm } from './ResultForm';
import { TeamRoom } from './TeamRoom';
import { ring } from './tone';
import './ai-sales-agent.css';
import './live.css';
import './desk.css';

/**
 * Runs behind every dashboard page: tells the server that this salesperson is there, rings when a visitor calls,
 * and keeps an open call alive while they look at other pages.
 */
export function SalesDeskHost({ deskId, uid, onDeskPage, onRoom }: { deskId: string; uid: string; onDeskPage: boolean; onRoom: (open: boolean) => void }) {
  const { t, ar, language } = useCopy();
  const state = useDesk();
  const [small, setSmall] = useState(false);
  const [error, setError] = useState('');
  const [closing, setClosing] = useState('');
  const [wrapUp, setWrapUp] = useState<CallRecord | null>(null);
  useEffect(() => followDesk(deskId, uid), [deskId, uid]);

  const mine = me(), incoming = state.room ? null : ringingForMe(state), open = myCall(state);
  const incomingId = incoming?.id ?? '', caller = incoming ? visitorName(incoming, t) : '';
  const callerNow = useRef(caller); // The visitor may add their name while it rings.
  useEffect(() => { callerNow.current = caller; }, [caller]);
  // An alert on this device asks whether this page rings by itself (public/sw.js).
  useEffect(() => {
    const workers = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    const here = (event: MessageEvent) => { if (event.data?.type === 'sales-desk') event.ports[0]?.postMessage('here'); };
    workers?.addEventListener('message', here);
    workers?.startMessages();
    return () => workers?.removeEventListener('message', here);
  }, []);
  // A device that gets alerts from the service worker must not show the same call twice.
  const alerted = useRef(false);
  useEffect(() => { void thisDevice().then(id => { alerted.current = Boolean(id); }); }, [incomingId]);
  useEffect(() => {
    if (!incomingId) return;
    const stop = ring('incoming'), title = document.title;
    let on = false;
    const flash = window.setInterval(() => { on = !on; document.title = on ? `📞 ${callerNow.current}` : title; }, 1000);
    let note: Notification | null = null;
    try {
      if (!alerted.current && document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
        note = new Notification(t('Incoming call', 'مكالمة واردة'), { body: callerNow.current, tag: incomingId, requireInteraction: true });
        note.onclick = () => { window.focus(); note?.close(); };
      }
    } catch { /* Phones only allow these from a service worker. The sound still plays. */ }
    return () => { stop(); window.clearInterval(flash); document.title = title; note?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one ring for one call
  }, [incomingId]);

  // A call that ended while its page was closed still needs its result before the next one rings.
  const wrapId = !state.room && !open && mine?.wrapUp && mine.wrapUp !== closing ? mine.wrapUp : '';
  useEffect(() => (wrapId ? watchDeskCall(deskId, wrapId, setWrapUp) : setWrapUp(null)), [deskId, wrapId]);

  const roomId = state.room?.callId ?? '';
  // The layout keeps this mounted until the open call and its result are finished, even if the tool is switched off meanwhile.
  const holding = Boolean(state.room || wrapUp || state.mail || state.coach);
  useEffect(() => { onRoom(holding); }, [holding, onRoom]);
  useEffect(() => { setSmall(false); setError(''); }, [roomId]);
  const close = useCallback(() => { setClosing(roomId); closeRoom(); }, [roomId]);
  const again = async () => { setError(''); try { await reopenRoom(open!.id); } catch (failure) { setError(answerError(failure, t)); } };
  if (!state.desk) return null;

  return createPortal(
    <div className="sac-page sdk-layer" dir={ar ? 'rtl' : 'ltr'} lang={language}>
      {state.room && <CallRoom key={state.room.callId} callId={state.room.callId} media={state.room.media} shown={state.room.show} deskId={deskId} desk={state.desk} small={small} onSmall={setSmall} onClose={close} />}
      {state.coach && <TeamRoom key={state.coach.team.room} coach={state.coach} deskId={deskId} />}
      {/* Hidden, not closed, while they take another call: the text they were writing is still there afterwards. */}
      {state.mail && <div className="sdk-room sdk-room-over" hidden={Boolean(state.room)} role="dialog" aria-modal="true" aria-label={t('Email after the call', 'رسالة بعد المكالمة')}><div className="sdk-result-card"><FollowUp key={state.mail.id} call={state.mail} onDone={() => writeMail(null)} /></div></div>}
      {incoming && (!onDeskPage || state.mail) && <div className="sdk-alert" role="alertdialog" aria-label={t('Incoming call', 'مكالمة واردة')}><IncomingCall call={incoming} desk={state.desk} reps={state.reps} uid={uid} compact /></div>}
      {!state.room && open && <div className="sdk-alert sdk-alert-open" role="status">
        <p>{t('You are on a call with {name}.', 'أنت في مكالمة مع {name}.', { name: visitorName(open, t) })}</p>
        <button type="button" className="sdk-answer" onClick={() => void again()}>{t('Return to the call', 'العودة إلى المكالمة')}</button>
        {error && <p className="sac-error" role="alert">{error}</p>}
      </div>}
      {wrapUp?.status === 'ended' && !state.room && <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Call result', 'نتيجة المكالمة')}><div className="sdk-result-card"><ResultForm key={wrapUp.id} call={wrapUp} currency={state.desk.currency} onDone={() => { setClosing(wrapUp.id); setWrapUp(null); }} /></div></div>}
    </div>,
    document.body,
  );
}
