import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ExternalLink, FileText, Film, Image as ImageIcon, Package } from 'lucide-react';
import type { Shown } from './callStore';
import { useCopy } from './copy';
import { secureUrl, videoPlayer } from './format';
import { StreamVideo } from './StreamVideo';

const ICONS: Record<string, typeof FileText> = { image: ImageIcon, video: Film, offer: Package };

export function VideoPlayer({ url, title }: { url: string; title: string }) {
  const player = videoPlayer(url), file = secureUrl(url);
  if (player) return <iframe className="slv-player" src={player} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />;
  return file ? <video className="slv-player" src={file} controls playsInline preload="metadata" /> : null;
}

/** Fetches the next picture while this one is looked at, so it is there at once when it is shown. */
export function useAhead(show: Shown | undefined) {
  const url = secureUrl(show?.ahead);
  useEffect(() => {
    if (!url) return;
    const picture = new Image();
    picture.src = url;
    // Kept until the next one, because a picture that nothing holds may be fetched a second time.
    return () => { picture.src = ''; };
  }, [url]);
}

/** Their screen, and until its first picture has arrived the reason why nothing is there yet. */
function SharedScreen({ stream }: { stream: MediaStream | null | undefined }) {
  const { t } = useCopy(), [arrived, setArrived] = useState(false);
  return <>
    {stream && <StreamVideo stream={stream} muted className="slv-screen" onPicture={() => setArrived(true)} />}
    {!arrived && <p className="slv-screen-wait" role="status">{t('Their screen is opening…', 'جارٍ فتح الشاشة المشتركة…')}</p>}
  </>;
}

/** True when there is something to look at, so the page can make room for it. */
export const isShowing = (show: Shown | undefined) => Boolean(show?.screen || show?.kind);

/** What the salesperson has put in front of the visitor. Both sides draw it from here, so they see the same thing. */
export function SharedView({ show, screen, hostName, agreement, onOpenFile }: { show: Shown; screen?: MediaStream | null; hostName: string; /** Each side has its own: one signs it, the other waits. */ agreement?: ReactNode; onOpenFile?: (id: string) => void }) {
  const { t } = useCopy();
  if (show.screen) {
    return (
      <section className="slv-show slv-show-screen" aria-label={t('Shared screen', 'الشاشة المشتركة')}>
        <SharedScreen stream={screen} />
      </section>
    );
  }
  if (show.kind === 'agreement') return <section className="slv-show" data-kind="agreement" aria-label={t('Agreement', 'اتفاق')}>{agreement}</section>;
  const url = secureUrl(show.url), title = show.title ?? '';
  const open = url && <a className="sac-primary slv-open" href={url} target="_blank" rel="noopener noreferrer">{show.button || t('Open', 'افتح')}{show.kind === 'offer' ? <ArrowRight size={17} className="slv-flip" /> : <ExternalLink size={16} />}</a>;
  return (
    <section className="slv-show" data-kind={show.kind} aria-live="polite">
      {show.steps ? <span className="slv-progress" aria-hidden="true"><i style={{ inlineSize: `${Math.round(100 * (show.step ?? 1) / show.steps)}%` }} /></span> : null}
      {show.kind === 'folder' && <>
        <span className="slv-eyebrow">{t('Shared folder', 'مجلد مشترك')}</span>
        <h2>{title || t('{name} shared a folder', '{name} شارك معك مجلدًا', { name: hostName })}</h2>
        <p>{t('Open any file. The call stays on.', 'افتح أي ملف. المكالمة مستمرة.')}</p>
        <ul className="slv-files">
          {(show.files ?? []).map(file => {
            const Icon = ICONS[file.kind] ?? FileText, address = secureUrl(file.url);
            const inside = <><span className="slv-file-icon"><Icon size={17} /></span><b><bdi>{file.title}</bdi></b><ArrowRight size={16} className="slv-flip" /></>;
            return <li key={file.id}>{address ? <a href={address} target="_blank" rel="noopener noreferrer" onClick={() => onOpenFile?.(file.id)}>{inside}</a> : <span>{inside}</span>}</li>;
          })}
        </ul>
      </>}
      {(show.kind === 'image' || show.kind === 'slide') && url && <img className="slv-image" src={url} alt={title} />}
      {show.kind === 'video' && url && <VideoPlayer url={url} title={title} />}
      {show.kind === 'pdf' && url && <iframe className="slv-pdf" src={url} title={title} />}
      {show.kind !== 'folder' && title && <h2><bdi>{title}</bdi></h2>}
      {show.body && <p className="slv-body">{show.body}</p>}
      {show.kind === 'offer' && <>
        <dl className="slv-offer">
          {(show.lines ?? []).map((line, index) => <div key={index}><dt>{line.label}</dt><dd>{line.value}</dd></div>)}
          {show.price && <div data-total="true"><dt>{t('On this call', 'سعر هذه المكالمة')}</dt><dd>{show.price}</dd></div>}
        </dl>
        {open}
      </>}
      {(show.kind === 'pdf' || show.kind === 'file' || show.kind === 'link') && open}
    </section>
  );
}
