import url from '../../assets/live-page/film.mp4';
import poster from '../../assets/live-page/film.webp';
import type { PageFilm } from './liveApi';

/** The film that comes with the app, kept with the website's own files: "Woman talking in front of the camera" by Antoni Shkraba, free for business use, pexels.com/video/8048443. */
export const READY_FILM: Pick<PageFilm, 'url' | 'poster' | 'wide' | 'seconds'> = { url, poster, wide: false, seconds: 14 };
