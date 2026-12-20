import { useEffect, useMemo, useState } from 'react';
import { extractBrandMark, resolveCachedInlineLogo } from '../../branding/preloaderBrand';

export function SidebarBrandLogo({ src, name, className, collapsed, wordmark = false, onShape }: {
  src: string;
  name: string;
  className: string;
  collapsed: boolean;
  wordmark?: boolean;
  /** Reports whether the loaded logo is a wide (wordmark-style) image. */
  onShape?: (wide: boolean, src: string) => void;
}) {
  const mark = useMemo(() => collapsed ? extractBrandMark(src) : '', [collapsed, src]);
  const inlinePreview = useMemo(() => (!mark ? resolveCachedInlineLogo(src) : ''), [mark, src]);
  const [decodedRemoteSrc, setDecodedRemoteSrc] = useState('');
  const [wideLogo, setWideLogo] = useState('');
  const alt = `${name} logo`;

  useEffect(() => {
    if (!inlinePreview || inlinePreview === src) return;
    let active = true;
    const img = new Image();
    img.src = src;
    img
      .decode()
      .then(() => {
        if (active) setDecodedRemoteSrc(src);
      })
      .catch(() => {
        /* keep working inline copy if network decode fails */
      });
    return () => {
      active = false;
    };
  }, [inlinePreview, src]);

  if (collapsed && !mark && (wordmark || wideLogo === src)) {
    return <span className="sidebar-brand-initial" role="img" aria-label={alt}>{Array.from(name.trim())[0]?.toLocaleUpperCase()}</span>;
  }

  const displaySrc = mark || (inlinePreview && inlinePreview !== src && decodedRemoteSrc !== src ? inlinePreview : src);

  return <img src={displaySrc} alt={alt} className={className} onLoad={({currentTarget}) => {
    const wide = currentTarget.naturalWidth > currentTarget.naturalHeight * 1.5;
    if (!mark && wide) setWideLogo(src);
    if (!mark) onShape?.(wide, src);
  }}/>;
}
