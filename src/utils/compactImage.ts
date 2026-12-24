/**
 * Compresses uploaded raster images via HTMLCanvasElement so inline data URLs
 * remain crisp while staying safely inside Firestore's 1 MiB document limit.
 */
const MAX_TARGET_DATA_URL_LENGTH = 115_000;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

function readRawFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read this image.'));
    reader.readAsDataURL(file);
  });
}

export async function compressDataUrlImage(
  dataUrl: string,
  maxDimension = 1200,
  initialQuality = 0.82
): Promise<string> {
  if (
    typeof document === 'undefined' ||
    !dataUrl.startsWith('data:image/') ||
    dataUrl.startsWith('data:image/svg') ||
    dataUrl.length <= MAX_TARGET_DATA_URL_LENGTH
  ) {
    return dataUrl;
  }

  try {
    const img = await loadImageElement(dataUrl);
    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;

    const attempts: Array<{ dim: number; quality: number; mime: string }> = [
      { dim: maxDimension, quality: initialQuality, mime: 'image/webp' },
      { dim: 960, quality: 0.74, mime: 'image/webp' },
      { dim: 800, quality: 0.66, mime: 'image/jpeg' },
      { dim: 640, quality: 0.58, mime: 'image/jpeg' },
    ];

    let best = dataUrl;
    for (const attempt of attempts) {
      const ratio = Math.min(1, attempt.dim / Math.max(naturalW, naturalH));
      const targetW = Math.max(1, Math.round(naturalW * ratio));
      const targetH = Math.max(1, Math.round(naturalH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      if (attempt.mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      let encoded = canvas.toDataURL(attempt.mime, attempt.quality);
      if (attempt.mime === 'image/webp' && !encoded.startsWith('data:image/webp')) {
        encoded = canvas.toDataURL('image/jpeg', attempt.quality);
      }
      if (encoded.length < best.length) {
        best = encoded;
      }
      if (best.length <= MAX_TARGET_DATA_URL_LENGTH) {
        return best;
      }
    }
    return best;
  } catch {
    return dataUrl;
  }
}

export async function readCompactImageDataUrl(
  file: File,
  options?: { maxBytes?: number; maxDimension?: number; quality?: number }
): Promise<string> {
  const maxBytes = options?.maxBytes ?? 5 * 1024 * 1024;
  if (!file.type.startsWith('image/') || file.size > maxBytes) {
    throw new Error('Choose a JPG, PNG or WebP image under 5 MB.');
  }
  const raw = await readRawFileAsDataUrl(file);
  return compressDataUrlImage(raw, options?.maxDimension ?? 1200, options?.quality ?? 0.82);
}

function hasOversizedInlineImage(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.startsWith('data:image/') && !value.startsWith('data:image/svg') && value.length > MAX_TARGET_DATA_URL_LENGTH;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (hasOversizedInlineImage(value[i])) return true;
    }
    return false;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (hasOversizedInlineImage(v)) return true;
    }
  }
  return false;
}

export async function compactInlineImagesDeep<T>(value: T): Promise<T> {
  if (!hasOversizedInlineImage(value)) return value;
  return compactInlineImagesDeepInner(value);
}

async function compactInlineImagesDeepInner<T>(value: T): Promise<T> {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > MAX_TARGET_DATA_URL_LENGTH) {
      return (await compressDataUrlImage(value, 1080, 0.76)) as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    const out = await Promise.all(value.map(item => compactInlineImagesDeepInner(item)));
    return out as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = await Promise.all(
      Object.entries(value as Record<string, unknown>).map(async ([k, v]) => [k, await compactInlineImagesDeepInner(v)] as const)
    );
    return Object.fromEntries(entries) as T;
  }
  return value;
}
