export type MediaProblem = 'blocked' | 'missing' | 'in-use' | 'unsupported';

/** Camera and microphone, or the microphone alone when asked for or on a device with no camera. */
export async function openMedia(soundOnly = false): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError');
  const audio = { echoCancellation: true, noiseSuppression: true };
  if (soundOnly) return navigator.mediaDevices.getUserMedia({ audio });
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (error) {
    if ((error as DOMException).name !== 'NotFoundError') throw error;
    return navigator.mediaDevices.getUserMedia({ audio });
  }
}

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
