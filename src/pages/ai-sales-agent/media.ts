export type MediaProblem = 'blocked' | 'missing' | 'in-use' | 'unsupported';

const CAMERA: MediaTrackConstraints = { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };

/** What someone brings into a call. */
export type Devices = { camera: boolean; mic: boolean };
export const EVERYTHING: Devices = { camera: true, mic: true };
export const canOpenDevices = () => Boolean(navigator.mediaDevices?.getUserMedia);

/** Opens only what is wanted, so nobody is asked about a camera they do not use. A device without a camera gives its microphone alone. */
export async function openMedia({ camera, mic }: Devices = EVERYTHING): Promise<MediaStream> {
  if (!camera && !mic) return new MediaStream();
  if (!canOpenDevices()) throw new DOMException('', 'NotSupportedError');
  const audio = { echoCancellation: true, noiseSuppression: true };
  try {
    return await navigator.mediaDevices.getUserMedia({ ...(mic ? { audio } : {}), ...(camera ? { video: CAMERA } : {}) });
  } catch (error) {
    if ((error as DOMException).name !== 'NotFoundError' || !camera || !mic) throw error;
    return navigator.mediaDevices.getUserMedia({ audio });
  }
}

/** One device, for someone who turns it on during a call. */
export const openDevice = async (kind: keyof Devices): Promise<MediaStreamTrack> => (await openMedia({ camera: kind === 'camera', mic: kind === 'mic' })).getTracks()[0];

export function mediaProblem(error: unknown): MediaProblem {
  const name = (error as DOMException)?.name;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  if (name === 'NotReadableError' || name === 'AbortError') return 'in-use';
  if (name === 'NotSupportedError' || name === 'TypeError') return 'unsupported';
  return 'blocked';
}

export const stopMedia = (stream: MediaStream | null) => stream?.getTracks().forEach(track => track.stop());

/** Someone who muted themselves stays muted when the screen changes. */
export const trackOn = (stream: MediaStream | null, kind: 'audio' | 'video') => stream?.getTracks().find(track => track.kind === kind)?.enabled ?? true;
