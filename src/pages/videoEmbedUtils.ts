export type ResolvedVideoSource =
  | { kind: 'empty' }
  | { kind: 'html'; html: string }
  | { kind: 'direct'; src: string }
  | { kind: 'embed'; src: string };

const HTML_SNIPPET_RE =
  /<\s*(?:iframe|video|embed|object|source|script|div|figure|section|wistia-player|mux-player|lite-youtube)\b/i;

export function isRawVideoEmbedHtml(input?: string): boolean {
  if (!input) return false;
  const trimmed = input.trim();
  return trimmed.startsWith('<') || HTML_SNIPPET_RE.test(trimmed);
}

function appendEmbedAutoplayParams(
  baseUrl: string,
  options?: { autoplay?: boolean; muted?: boolean },
): string {
  const autoplay = options?.autoplay === true;
  const muted = options?.muted === true;
  try {
    const parsed = new URL(baseUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (!parsed.searchParams.has('playsinline')) parsed.searchParams.set('playsinline', '1');
      if (!parsed.searchParams.has('rel')) parsed.searchParams.set('rel', '0');
      if (autoplay) parsed.searchParams.set('autoplay', '1');
      if (muted || autoplay) parsed.searchParams.set('mute', muted ? '1' : parsed.searchParams.get('mute') || '0');
      return parsed.toString();
    }
    if (host.includes('vimeo.com')) {
      if (autoplay) parsed.searchParams.set('autoplay', '1');
      if (muted) parsed.searchParams.set('muted', '1');
      return parsed.toString();
    }
    if (host.includes('loom.com') || host.includes('wistia.net') || host.includes('wistia.com')) {
      if (autoplay) parsed.searchParams.set('autoplay', '1');
      if (muted) parsed.searchParams.set('muted', '1');
      return parsed.toString();
    }
    return parsed.toString();
  } catch {
    const join = baseUrl.includes('?') ? '&' : '?';
    return autoplay || muted
      ? `${baseUrl}${join}autoplay=${autoplay ? 1 : 0}&mute=${muted ? 1 : 0}`
      : baseUrl;
  }
}

function normalizeKnownProviderEmbedUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const withProtocol = /^\/\//.test(trimmed) ? `https:${trimmed}` : trimmed;

  try {
    const parsed = new URL(withProtocol);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname;

    // YouTube: watch?v=, youtu.be/, /shorts/, /live/, /embed/
    if (host === 'youtu.be') {
      const id = path.split('/').filter(Boolean)[0];
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const targetHost = host === 'youtube-nocookie.com' ? 'www.youtube-nocookie.com' : 'www.youtube.com';
      if (path === '/watch') {
        const id = parsed.searchParams.get('v');
        if (id) return `https://${targetHost}/embed/${encodeURIComponent(id)}`;
      }
      const match = path.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/i);
      if (match?.[1]) {
        return `https://${targetHost}/embed/${encodeURIComponent(match[1])}`;
      }
    }

    // Vimeo: vimeo.com/123456, vimeo.com/123456/abcdef (unlisted hash), player.vimeo.com/video/123456
    if (host === 'vimeo.com') {
      const segments = path.split('/').filter(Boolean);
      const numericIdx = segments.findIndex(seg => /^\d+$/.test(seg));
      if (numericIdx >= 0) {
        const id = segments[numericIdx];
        const unlistedHash = segments[numericIdx + 1];
        const hashParam =
          unlistedHash && /^[a-z0-9]+$/i.test(unlistedHash)
            ? `?h=${encodeURIComponent(unlistedHash)}`
            : parsed.searchParams.get('h')
              ? `?h=${encodeURIComponent(parsed.searchParams.get('h')!)}`
              : '';
        return `https://player.vimeo.com/video/${id}${hashParam}`;
      }
    }
    if (host === 'player.vimeo.com' && path.startsWith('/video/')) {
      return parsed.toString();
    }

    // Loom: loom.com/share/ID -> loom.com/embed/ID
    if (host === 'loom.com' || host.endsWith('.loom.com')) {
      const loomMatch = path.match(/^\/(?:share|embed)\/([a-z0-9]+)/i);
      if (loomMatch?.[1]) {
        return `https://www.loom.com/embed/${loomMatch[1]}`;
      }
    }

    // Wistia: *.wistia.com/medias/ID or fast.wistia.net/embed/iframe/ID
    if (host.endsWith('wistia.com') || host.endsWith('wistia.net')) {
      const wistiaMatch = path.match(/\/(?:medias|embed\/iframe)\/([a-z0-9]+)/i);
      if (wistiaMatch?.[1]) {
        return `https://fast.wistia.net/embed/iframe/${wistiaMatch[1]}`;
      }
    }

    // Google Drive video share link -> /preview
    if (host === 'drive.google.com') {
      const driveMatch = path.match(/\/file\/d\/([^/]+)/);
      if (driveMatch?.[1]) {
        return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
      }
    }

    // Bunny Stream / Mediadeliver
    if (host === 'iframe.mediadelivery.net' || host.includes('player.cloudflarestream.com')) {
      return parsed.toString();
    }
  } catch {
    /* fall through to direct/heuristic checks */
  }

  return null;
}

export function isDirectPlayableVideoUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:video')) return true;
  if (/\.(?:mp4|webm|ogg|ogv|mov|m4v|m3u8)(?:$|[?#])/i.test(trimmed)) return true;
  if (
    /firebasestorage\.googleapis\.com\/.*alt=media/i.test(trimmed) ||
    /storage\.googleapis\.com\/[^?]+\.(?:mp4|webm|ogg|ogv|mov|m4v)/i.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function resolveVideoPlaybackSource(
  options: {
    videoUrl?: string;
    videoHtml?: string;
    elementType?: string;
    autoplay?: boolean;
    muted?: boolean;
  },
): ResolvedVideoSource {
  const rawHtml = (options.videoHtml || '').trim();
  if (rawHtml) {
    return isRawVideoEmbedHtml(rawHtml)
      ? { kind: 'html', html: rawHtml }
      : resolveVideoPlaybackSource({
          ...options,
          videoHtml: '',
          videoUrl: rawHtml,
        });
  }

  const rawUrl = (options.videoUrl || '').trim();
  if (!rawUrl) {
    return { kind: 'empty' };
  }

  if (isRawVideoEmbedHtml(rawUrl)) {
    return { kind: 'html', html: rawUrl };
  }

  const knownEmbed = normalizeKnownProviderEmbedUrl(rawUrl);
  if (knownEmbed) {
    return {
      kind: 'embed',
      src: appendEmbedAutoplayParams(knownEmbed, {
        autoplay: options.autoplay,
        muted: options.muted,
      }),
    };
  }

  if (isDirectPlayableVideoUrl(rawUrl) || options.elementType === 'HTML Video') {
    // Unless it clearly points to an embed/player iframe path, play direct stream in <video>
    if (!/\/embed\/|player\./i.test(rawUrl)) {
      return { kind: 'direct', src: rawUrl };
    }
  }

  return {
    kind: 'embed',
    src: appendEmbedAutoplayParams(rawUrl, {
      autoplay: options.autoplay,
      muted: options.muted,
    }),
  };
}
