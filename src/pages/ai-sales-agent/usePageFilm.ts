import { useEffect, useState } from 'react';
import type { PageFilm } from './liveApi';

type Files = Pick<PageFilm, 'url' | 'poster' | 'wide' | 'seconds'>;
/** Said by the button on the first screen, heard by the 40-second film further down. */
export const PLAY_FILM = 'slw-play-film';
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Someone who saves data, or is on a very slow line, keeps the picture. */
const sparing = () => { const line = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return Boolean(line?.saveData || /2g/.test(line?.effectiveType ?? '')); };

/** The picture first and the film after it, once the page itself is there. `wanted`: nothing is fetched before that. */
export function usePageFilm(film: PageFilm | undefined, wanted = true) {
  const [files, setFiles] = useState<Files | null>(film?.kind === 'own' ? film : null), [load, setLoad] = useState(false);
  useEffect(() => {
    let current = true;
    if (film?.kind === 'own') setFiles(film);
    // The film that comes with the app is only fetched by a page that shows it.
    else if (film?.kind === 'ready' && wanted) void import('./readyFilm').then(({ READY_FILM }) => { if (current) setFiles(READY_FILM); }).catch(() => undefined);
    else setFiles(null);
    return () => { current = false; };
  }, [film, wanted]);
  useEffect(() => {
    if (!files || !wanted || sparing() || calm()) return;
    let timer = 0;
    const start = () => { timer = window.setTimeout(() => setLoad(true), 300); };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
    return () => { window.clearTimeout(timer); window.removeEventListener('load', start); };
  }, [files, wanted]);
  return { files, load };
}
