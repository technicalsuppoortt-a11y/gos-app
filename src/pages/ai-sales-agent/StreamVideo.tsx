import { useEffect, useRef } from 'react';

/**
 * Shows a call and plays its sound. The two play apart, because a browser keeps a video silent until its first
 * picture arrives, and from someone whose camera is off that picture never comes.
 */
export function StreamVideo({ stream, muted, className, onBlocked, onPicture }: { stream: MediaStream; muted?: boolean; className: string; onBlocked?: (play: () => void) => void; /** The first picture is there. */ onPicture?: () => void }) {
  const picture = useRef<HTMLVideoElement>(null), speaker = useRef<HTMLAudioElement>(null);
  const sound = muted ? undefined : stream.getAudioTracks()[0];
  useEffect(() => {
    const video = picture.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    video.play().catch(() => undefined);
  }, [stream]);
  useEffect(() => {
    const audio = speaker.current;
    if (!audio || !sound) return;
    audio.srcObject = new MediaStream([sound]);
    // Some phones refuse to start sound until the person taps the page.
    audio.play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError') onBlocked?.(() => { void audio.play().catch(() => undefined); void picture.current?.play().catch(() => undefined); });
    });
    return () => { audio.srcObject = null; };
  }, [sound, onBlocked]);
  return <>
    <video ref={picture} className={className} autoPlay playsInline muted onLoadedData={onPicture} />
    {!muted && <audio ref={speaker} autoPlay />}
  </>;
}
