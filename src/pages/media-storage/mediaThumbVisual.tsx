import React, { useEffect, useRef, useState } from 'react';
import { Archive, FileSpreadsheet, FileText, Film, ImageOff, Music2 } from 'lucide-react';
import type { WorkspaceMediaItem } from '../../backend/mediaStorage';

const decodedThumbUrls = new Set<string>();

function parseDimensionsHint(dimensions?: string, compact = false): { width: number; height: number } {
  if (compact) return { width: 40, height: 40 };
  if (dimensions) {
    const match = dimensions.match(/(\d{2,5})\s*[×xX]\s*(\d{2,5})/);
    if (match) {
      const w = Number(match[1]);
      const h = Number(match[2]);
      if (w > 0 && h > 0) {
        const scale = Math.min(1, 480 / Math.max(w, h));
        return {
          width: Math.max(1, Math.round(w * scale)),
          height: Math.max(1, Math.round(h * scale)),
        };
      }
    }
  }
  return { width: 480, height: 300 };
}

const MediaThumbImage = React.memo(function MediaThumbImage({
  url,
  thumbnailUrl,
  alt,
  format,
  dimensions,
  compact,
  priority,
}: {
  url: string;
  thumbnailUrl?: string;
  alt: string;
  format: string;
  dimensions?: string;
  compact: boolean;
  priority: boolean;
}) {
  const [useFullFallback, setUseFullFallback] = useState(false);
  const src = useFullFallback ? url : (thumbnailUrl || url);
  const [loaded, setLoaded] = useState(() => decodedThumbUrls.has(src));
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const { width, height } = parseDimensionsHint(dimensions, compact);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0 && !loaded) {
      decodedThumbUrls.add(src);
      queueMicrotask(() => setLoaded(true));
    }
  }, [src, loaded]);

  if (failed || !src) {
    return (
      <div className="ms-type-visual is-broken" aria-hidden="true">
        <ImageOff size={compact ? 16 : 24} />
        {!compact && <small style={{ fontSize: 10.5, fontWeight: 700 }}>{format}</small>}
      </div>
    );
  }

  return (
    <>
      {!loaded && <span className="ms-thumb-skeleton" aria-hidden="true" />}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'auto' : 'low'}
        className={`ms-thumb-img${loaded ? ' is-loaded' : ''}`}
        onLoad={() => {
          decodedThumbUrls.add(src);
          setLoaded(true);
        }}
        onError={() => {
          if (!useFullFallback && thumbnailUrl && thumbnailUrl !== url) {
            setUseFullFallback(true);
            setLoaded(decodedThumbUrls.has(url));
            return;
          }
          setFailed(true);
          setLoaded(true);
        }}
      />
    </>
  );
});

/** Renders a media item's thumbnail visual (image, video, audio, or document icon). */
export function renderMediaThumbVisual(
  item: WorkspaceMediaItem,
  compact = false,
  priority = false,
) {
  const fmt = (item.fileFormat || 'FILE').toUpperCase();

  if (item.mediaType === 'image' && (item.thumbnailUrl || item.url)) {
    return (
      <MediaThumbImage
        key={`${item.thumbnailUrl ?? ''}|${item.url}`}
        url={item.url}
        thumbnailUrl={item.thumbnailUrl}
        alt={item.altText || item.name}
        format={fmt}
        dimensions={item.dimensions}
        compact={compact}
        priority={priority}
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
