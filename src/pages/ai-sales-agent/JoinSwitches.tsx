import { Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react';
import { useCopy, type Copy } from './copy';
import type { Devices, MediaProblem } from './media';
import type { VisitorCall } from './useVisitorCall';

export const deviceWords = (problem: MediaProblem, t: Copy) => ({
  missing: t('No camera or microphone was found on this device.', 'لا توجد كاميرا أو ميكروفون على هذا الجهاز.'),
  'in-use': t('Another app is using the camera. Close it, then try again.', 'تطبيق آخر يستخدم الكاميرا. أغلقه ثم حاول مرة أخرى.'),
  unsupported: t('This browser cannot open the camera.', 'هذا المتصفح لا يستطيع فتح الكاميرا.'),
  blocked: t('Allow the camera and microphone for this site, then try again.', 'اسمح بالكاميرا والميكروفون لهذا الموقع ثم حاول مرة أخرى.'),
}[problem]);

/** Before a call: come in with the camera on or off, and the microphone on or off. Not role="switch": theme-controls.css squeezes those into a track without room for words. */
export function JoinSwitches({ call }: { call: VisitorCall }) {
  const { t } = useCopy(), { camera, mic } = call.devices, busy = call.stage === 'asking';
  return (
    <div className="slv-join" role="group" aria-label={t('How you join', 'طريقة الانضمام')}>
      <button type="button" aria-pressed={camera} disabled={busy} onClick={() => void call.turn('camera', !camera)}>{camera ? <Video size={19} /> : <VideoOff size={19} />}{camera ? t('Camera on', 'الكاميرا مفتوحة') : t('Camera off', 'الكاميرا مغلقة')}</button>
      <button type="button" aria-pressed={mic} disabled={busy} onClick={() => void call.turn('mic', !mic)}>{mic ? <Mic size={19} /> : <MicOff size={19} />}{mic ? t('Microphone on', 'الميكروفون مفتوح') : t('Microphone off', 'الميكروفون مغلق')}</button>
    </div>
  );
}
export const askingFor = ({ camera, mic }: Devices, t: Copy) => (camera ? t('Press Allow to use your camera', 'اضغط سماح لاستخدام الكاميرا') : mic ? t('Press Allow to use your microphone', 'اضغط سماح لاستخدام الميكروفون') : t('Connecting…', 'جارٍ الاتصال…'));
/** What the other side gets to see and hear, in one line. */
export const joinNote = ({ camera, mic }: Devices, t: Copy) => (camera && mic ? t('You will be on video.', 'ستظهر بالفيديو.')
  : camera ? t('They see you, but do not hear you until you turn on the microphone.', 'سيراك الموظف، لكنه لن يسمعك حتى تفتح الميكروفون.')
  : mic ? t('They hear you, but do not see you.', 'سيسمعك الموظف دون أن يراك.')
  : t('You see and hear them, and write in the chat.', 'سترى الموظف وتسمعه، وتكتب في المحادثة.'));

/** During a call: the same two, as round buttons. */
export function DeviceButtons({ call }: { call: VisitorCall }) {
  const { t } = useCopy(), { devices: { camera, mic }, turning } = call;
  return <>
    <button type="button" aria-pressed={!mic} disabled={Boolean(turning)} aria-label={mic ? t('Mute microphone', 'كتم الميكروفون') : t('Unmute microphone', 'تشغيل الميكروفون')} onClick={() => void call.turn('mic', !mic)}>{turning === 'mic' ? <Loader2 size={20} className="sac-spin" /> : mic ? <Mic size={20} /> : <MicOff size={20} />}</button>
    <button type="button" aria-pressed={!camera} disabled={Boolean(turning)} aria-label={camera ? t('Turn camera off', 'إيقاف الكاميرا') : t('Turn camera on', 'تشغيل الكاميرا')} onClick={() => void call.turn('camera', !camera)}>{turning === 'camera' ? <Loader2 size={20} className="sac-spin" /> : camera ? <Video size={20} /> : <VideoOff size={20} />}</button>
  </>;
}
