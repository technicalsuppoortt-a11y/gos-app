import { useEffect, useRef, useState } from 'react';
import type { PageFilm } from './liveApi';

/** A film without sound over its own first picture. A phone that saves its battery refuses to play it, and then the picture stays. */
export function FilmPicture({ files, load, moving }: { files: Pick<PageFilm, 'url' | 'poster'>; load: boolean; moving: boolean }) {
  const video = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false);
  useEffect(() => { const film = video.current; if (!film) return; if (moving) film.play().catch(() => setOn(false)); else film.pause(); }, [moving, load, files]);
  return <>
    <img src={files.poster} alt="" className="slw-film" fetchPriority="high" />
    {load && <video ref={video} className="slw-film" src={files.url} muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback tabIndex={-1} data-on={on} onPlaying={() => setOn(true)} onError={() => setOn(false)} />}
  </>;
}
