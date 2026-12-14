import { useMemo, useState } from 'react';
import { extractBrandMark } from '../../branding/preloaderBrand';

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
  const [wideLogo, setWideLogo] = useState('');
  const alt = `${name} logo`;

  if (collapsed && !mark && (wordmark || wideLogo === src)) {
    return <span className="sidebar-brand-initial" role="img" aria-label={alt}>{Array.from(name.trim())[0]?.toLocaleUpperCase()}</span>;
  }

  return <img src={mark || src} alt={alt} className={className} onLoad={({currentTarget}) => {
    const wide = currentTarget.naturalWidth > currentTarget.naturalHeight * 1.5;
    if (!mark && wide) setWideLogo(src);
    if (!mark) onShape?.(wide, src);
  }}/>;
}
