import { useEffect, useRef } from 'react';

export function StreamVideo({ stream, muted, className, onBlocked }: { stream: MediaStream; muted?: boolean; className: string; onBlocked?: (play: () => void) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    // Some phones refuse to start sound until the person taps the page.
    video.play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError') onBlocked?.(() => void video.play().catch(() => undefined));
    });
  }, [stream, onBlocked]);
  return <video ref={ref} className={className} autoPlay playsInline muted={muted} />;
}
