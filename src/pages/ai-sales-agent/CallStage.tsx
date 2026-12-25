import { useEffect, useState, type ReactNode } from 'react';
import { Mic, MicOff, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { useCopy } from './copy';
import { StreamVideo } from './StreamVideo';

/** The video screen both sides share: the other person large, your own camera small, the buttons below. */
export function CallStage({ local, remote, remoteCamera = true, title, status, live, children, onEnd }: {
  local: MediaStream | null;
  remote: MediaStream | null;
  remoteCamera?: boolean;
  title: string;
  status: string;
  live: boolean;
  children?: ReactNode;
  onEnd: () => void;
}) {
  const { t } = useCopy();
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [unblock, setUnblock] = useState<(() => void) | null>(null);
  const [onBlocked] = useState(() => (play: () => void) => setUnblock(() => play));
  const hasMic = Boolean(local?.getAudioTracks().length);
  const hasCamera = Boolean(local?.getVideoTracks().length);

  useEffect(() => { local?.getAudioTracks().forEach(track => { track.enabled = micOn; }); }, [local, micOn]);
  useEffect(() => { local?.getVideoTracks().forEach(track => { track.enabled = cameraOn; }); }, [local, cameraOn]);

  return (
    <section className="sac-stage" aria-label={t('Video call', 'مكالمة فيديو')}>
      {remote && <StreamVideo stream={remote} className="sac-remote" onBlocked={onBlocked} />}
      {(!remote || !remoteCamera) && <div className="sac-cover">{children ?? <span className="sac-pulse"><Video size={30} /></span>}</div>}
      <header className="sac-bar">
        <b>{title}</b>
        <span className="sac-status" data-live={live} role="status">{status}</span>
      </header>
      {local && hasCamera && <div className="sac-self" data-off={!cameraOn}><StreamVideo stream={local} muted className="sac-self-video" /></div>}
      {unblock && <button type="button" className="sac-unblock" onClick={() => { unblock(); setUnblock(null); }}><Volume2 size={18} />{t('Tap to turn on the sound', 'اضغط لتشغيل الصوت')}</button>}
      <div className="sac-controls">
        {hasMic && <button type="button" aria-pressed={!micOn} aria-label={micOn ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => setMicOn(on => !on)}>{micOn ? <Mic size={20} /> : <MicOff size={20} />}</button>}
        {hasCamera && <button type="button" aria-pressed={!cameraOn} aria-label={cameraOn ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => setCameraOn(on => !on)}>{cameraOn ? <Video size={20} /> : <VideoOff size={20} />}</button>}
        <button type="button" className="sac-end" onClick={onEnd}><PhoneOff size={20} /><span>{t('End call', 'إنهاء المكالمة')}</span></button>
      </div>
    </section>
  );
}
