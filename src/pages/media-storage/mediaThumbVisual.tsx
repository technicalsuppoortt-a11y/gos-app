import { Archive, FileSpreadsheet, FileText, Film, Music2 } from 'lucide-react';
import type { WorkspaceMediaItem } from '../../backend/mediaStorage';

/** Renders a media item's thumbnail visual (image, video, audio, or document icon). */
export function renderMediaThumbVisual(item: WorkspaceMediaItem, compact = false) {
  const fmt = (item.fileFormat || 'FILE').toUpperCase();

  if (item.mediaType === 'image' && item.url) {
    return (
      <img
        src={item.url}
        alt={item.altText || item.name}
        loading="lazy"
        decoding="async"
      />
    );
  }

  if (item.mediaType === 'video') {
    const isDirectVideo =
      Boolean(item.url) &&
      !/youtu\.?be|youtube\.com|vimeo\.com/i.test(item.url) &&
      !item.url.includes('/product-access?');
    if (isDirectVideo && !compact) {
      return (
        <video
          src={item.url}
          muted
          playsInline
          preload="metadata"
        />
      );
    }
    return (
      <div className="ms-type-visual is-video">
        <Film size={compact ? 18 : 28} />
        {!compact && <small style={{ fontSize: 10.5, fontWeight: 700 }}>{fmt}</small>}
      </div>
    );
  }

  if (item.mediaType === 'audio') {
    return (
      <div className="ms-type-visual is-audio">
        <Music2 size={compact ? 18 : 26} />
        {!compact && (
          <div className="ms-audio-bars" aria-hidden="true">
            <span style={{ height: 7 }} />
            <span style={{ height: 14 }} />
            <span style={{ height: 10 }} />
            <span style={{ height: 17 }} />
            <span style={{ height: 11 }} />
            <span style={{ height: 15 }} />
            <span style={{ height: 8 }} />
          </div>
        )}
      </div>
    );
  }

  const isPdf = fmt === 'PDF';
  const isSheet = ['XLSX', 'XLS', 'CSV'].includes(fmt);
  const isZip = ['ZIP', 'RAR', '7Z'].includes(fmt);
  const cls = isPdf ? 'is-pdf' : isSheet ? 'is-sheet' : 'is-doc';
  const DocIcon = isSheet ? FileSpreadsheet : isZip ? Archive : FileText;

  return (
    <div className={`ms-type-visual ${cls}`}>
      <DocIcon size={compact ? 18 : 28} />
      {!compact && <small style={{ fontSize: 10.5, fontWeight: 800 }}>{fmt}</small>}
    </div>
  );
}
