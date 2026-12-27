import { useState } from 'react';
import { Ear, Loader2, Phone, Video } from 'lucide-react';
import { useCopy } from './copy';
import { startCoaching, teamThere, type CallRecord } from './desk';
import { answerError, visitorName } from './deskText';
import { MicSwitch, useSince } from './IncomingCall';

/** For managers: the calls that are going on now, and the two open ways to help on one. */
export function LiveCalls({ calls, listening, free }: { calls: CallRecord[]; /** The account allows managers to listen. */ listening: boolean; /** This manager is not on a call of their own. */ free: boolean }) {
  const { t } = useCopy();
  if (!calls.length) return null;
  return <section className="sac-card"><h2>{t('Calls going on now', 'مكالمات جارية الآن')}</h2><ul className="sdk-rows">{calls.map(call => <LiveRow key={call.id} call={call} listening={listening} free={free} />)}</ul></section>;
}

function LiveRow({ call, listening, free }: { call: CallRecord; listening: boolean; free: boolean }) {
  const { t } = useCopy(), since = useSince(call.answeredAt);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [mic, setMic] = useState(true);
  const other = teamThere(call) ? call.team! : null, can = free && !other;
  const go = async (how: 'camera' | 'sound' | 'listen') => { setBusy(how); setError(''); try { await startCoaching(call, how === 'listen' ? 'listen' : 'join', { camera: how === 'camera', mic }); } catch (failure) { setError(answerError(failure, t)); } finally { setBusy(''); } };
  const icon = (how: string, Icon: typeof Ear) => (busy === how ? <Loader2 size={16} className="sac-spin" /> : <Icon size={16} />);
  return <li>
    <div><b><bdi>{call.repName}</bdi></b><small>{[t('With {name}', 'مع {name}', { name: visitorName(call, t) }), other && (other.mode === 'join' ? t('{name} joined the call', 'انضم {name} إلى المكالمة', { name: other.name }) : t('{name} is listening', '{name} يستمع', { name: other.name }))].filter(Boolean).join(' · ')}</small>{error && <p className="sac-error" role="alert">{error}</p>}</div>
    <span dir="ltr" className="sdk-clock">{since}</span>
    {can && <div className="sdk-row-actions">
      {listening && call.mayListen && <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void go('listen')}>{icon('listen', Ear)}{t('Listen', 'استمع')}</button>}
      <button type="button" className="sac-primary" disabled={Boolean(busy)} onClick={() => void go('camera')}>{icon('camera', Video)}{t('Join with camera', 'انضم بالكاميرا')}</button>
      <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void go('sound')}>{icon('sound', Phone)}{t('Join without camera', 'انضم بدون كاميرا')}</button>
      <MicSwitch on={mic} disabled={Boolean(busy)} onChange={setMic} />
    </div>}
  </li>;
}
