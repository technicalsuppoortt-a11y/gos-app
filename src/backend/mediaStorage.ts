import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, backendError, db, storage } from './firebase';
import { registerScopedCacheClearer } from './bootCache';
import { decodeFirestoreValue, encodeFirestoreValue } from './firestoreCodec';
import { cloudStorage } from './workspace';
import { store, type RootState } from '../store';

let storageSdkPromise: Promise<typeof import('firebase/storage')> | null = null;
function loadStorageSdk() {
  if (!storageSdkPromise) storageSdkPromise = import('firebase/storage');
  return storageSdkPromise;
}

export type WorkspaceMediaKind = 'image' | 'video' | 'audio' | 'file';
export type WorkspaceMediaStatus = 'Active' | 'Inactive';

export interface WorkspaceMediaItem {
  id: string;
  tenantId: string;
  name: string;
  mediaType: WorkspaceMediaKind;
  status: WorkspaceMediaStatus;
  active: boolean;
  url: string;
  thumbnailUrl?: string;
  storagePath?: string;
  thumbnailStoragePath?: string;
  sourceFileName?: string;
  mimeType?: string;
  fileFormat: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  dimensions?: string;
  duration?: string;
  durationSeconds?: number;
  category?: string;
  tags: string[];
  altText?: string;
  description?: string;
  isExternalUrl?: boolean;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceMediaStats {
  totalCount: number;
  activeCount: number;
  inactiveCount: number;
  imageCount: number;
  videoCount: number;
  audioCount: number;
  fileCount: number;
  totalBytes: number;
  totalSizeLabel: string;
}

export const MAX_MEDIA_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB per file

const IMAGE_EXTENSIONS = new Set([
  'PNG',
  'JPG',
  'JPEG',
  'WEBP',
  'SVG',
  'GIF',
  'AVIF',
  'JFIF',
  'BMP',
  'ICO',
]);

const VIDEO_EXTENSIONS = new Set([
  'MP4',
  'WEBM',
  'MOV',
  'M4V',
  'OGV',
  'AVI',
  'MKV',
]);

const AUDIO_EXTENSIONS = new Set([
  'MP3',
  'WAV',
  'OGG',
  'M4A',
  'AAC',
  'FLAC',
  'OPUS',
]);

const sessionBlobCache = new Map<string, string>();
const fallbackSubscribers = new Set<() => void>();

function notifyFallbackSubscribers() {
  for (const fn of fallbackSubscribers) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

export function sanitizeCloudMessage(raw: string): string {
  return raw
    .replace(/firebase\s*storage/gi, 'Cloud Storage')
    .replace(/firebase/gi, 'Cloud')
    .trim();
}

export function formatMediaBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round((bytes / 1024) * 10) / 10)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  }
  return `${Math.round((bytes / (1024 * 1024 * 1024)) * 100) / 100} GB`;
}

export function formatMediaDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function extractExtension(nameOrUrl: string): string {
  const clean = (nameOrUrl || '').trim().split('?')[0].split('#')[0];
  const lastSegment = clean.split('/').pop() || '';
  if (!lastSegment.includes('.')) return '';
  const ext = lastSegment.split('.').pop()?.trim().toUpperCase() || '';
  if (ext === 'JPEG' || ext === 'JFIF') return 'JPG';
  return /^[A-Z0-9]{2,8}$/.test(ext) ? ext : '';
}

export function detectMediaFormat(nameOrUrl: string, mimeType?: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('svg')) return 'SVG';
  if (mime.includes('png')) return 'PNG';
  if (mime.includes('webp')) return 'WEBP';
  if (mime.includes('gif')) return 'GIF';
  if (mime.includes('avif')) return 'AVIF';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPG';
  if (mime.includes('mp4')) return 'MP4';
  if (mime.includes('webm')) return 'WEBM';
  if (mime.includes('quicktime') || mime.includes('mov')) return 'MOV';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'MP3';
  if (mime.includes('wav')) return 'WAV';
  if (mime.includes('ogg')) return mime.startsWith('video/') ? 'OGV' : 'OGG';
  if (mime.includes('m4a') || mime.includes('mp4a') || mime.includes('aac')) return 'M4A';
  if (mime.includes('pdf')) return 'PDF';
  if (mime.includes('wordprocessingml') || mime.endsWith('/msword')) return 'DOCX';
  if (mime.includes('spreadsheetml') || mime.includes('excel')) return 'XLSX';
  if (mime.includes('presentationml') || mime.includes('powerpoint')) return 'PPTX';
  if (mime.includes('csv')) return 'CSV';
  if (mime.includes('zip')) return 'ZIP';
  if (mime.includes('json')) return 'JSON';
  if (mime.startsWith('text/')) return 'TXT';

  const ext = extractExtension(nameOrUrl);
  if (ext) return ext;

  if (/youtu\.?be|youtube\.com/i.test(nameOrUrl)) return 'YOUTUBE';
  if (/vimeo\.com/i.test(nameOrUrl)) return 'VIMEO';
  if (/soundcloud\.com/i.test(nameOrUrl)) return 'AUDIO';

  if (mime.startsWith('image/')) return 'IMG';
  if (mime.startsWith('video/')) return 'VIDEO';
  if (mime.startsWith('audio/')) return 'AUDIO';
  return 'FILE';
}

export function detectMediaKind(
  nameOrUrl: string,
  mimeType?: string,
  explicitFormat?: string,
): WorkspaceMediaKind {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';

  const fmt = (explicitFormat || detectMediaFormat(nameOrUrl, mimeType)).toUpperCase();
  if (IMAGE_EXTENSIONS.has(fmt) || fmt === 'IMG') return 'image';
  if (
    VIDEO_EXTENSIONS.has(fmt) ||
    fmt === 'VIDEO' ||
    fmt === 'YOUTUBE' ||
    fmt === 'VIMEO' ||
    /youtu\.?be|youtube\.com|vimeo\.com/i.test(nameOrUrl)
  ) {
    return 'video';
  }
  if (
    AUDIO_EXTENSIONS.has(fmt) ||
    fmt === 'AUDIO' ||
    /soundcloud\.com/i.test(nameOrUrl)
  ) {
    return 'audio';
  }

  const raw = (nameOrUrl || '').trim().toLowerCase();
  if (raw.startsWith('data:image/')) return 'image';
  if (raw.startsWith('data:video/')) return 'video';
  if (raw.startsWith('data:audio/')) return 'audio';

  return 'file';
}

export function mediaTimestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value === 'object' && value !== null) {
    const maybeToDate = (value as { toDate?: () => Date }).toDate;
    if (typeof maybeToDate === 'function') {
      try {
        return maybeToDate.call(value).getTime();
      } catch {
        /* ignore */
      }
    }
    const secs =
      (value as { seconds?: number; _seconds?: number }).seconds ??
      (value as { _seconds?: number })._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) return secs * 1000;
  }
  return 0;
}

export function formatMediaTimestamp(value: unknown, language = 'en'): string {
  const ms = mediaTimestampToMillis(value);
  if (!ms) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return language.toLowerCase().startsWith('ar')
    ? `${y}-${m}-${day} · ${hh}:${mm}`
    : `${y}-${m}-${day}, ${hh}:${mm}`;
}

function resolveActiveScope(): { tenantId: string; uid: string } {
  const { tenant, user } = store.getState().auth;
  const uid = user?.id || auth.currentUser?.uid || '';
  const tenantId = tenant?.id || (uid ? `workspace-${uid}` : '');
  if (!tenantId || !uid) {
    throw new Error('Please sign in to access Workspace Media Storage.');
  }
  return { tenantId, uid };
}

function fallbackStorageKey(tenantId: string): string {
  return `gos.media-storage.v1:${tenantId}`;
}

function readFallbackItems(tenantId: string): WorkspaceMediaItem[] {
  if (!tenantId) return [];
  try {
    const raw = cloudStorage.getItem(fallbackStorageKey(tenantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item.id === 'string'))
      .map(item => normalizeMediaDoc(String(item.id), item, tenantId));
  } catch {
    return [];
  }
}

function writeFallbackItems(tenantId: string, items: WorkspaceMediaItem[]) {
  if (!tenantId) return;
  try {
    void cloudStorage.setItem(fallbackStorageKey(tenantId), JSON.stringify(items), {
      silent: true,
    });
    notifyFallbackSubscribers();
  } catch {
    /* ignore quota errors */
  }
}

function upsertFallbackItem(tenantId: string, item: WorkspaceMediaItem) {
  const existing = readFallbackItems(tenantId).filter(x => x.id !== item.id);
  writeFallbackItems(tenantId, [item, ...existing]);
}

function removeFallbackItem(tenantId: string, id: string) {
  const existing = readFallbackItems(tenantId);
  if (!existing.some(x => x.id === id)) return;
  writeFallbackItems(
    tenantId,
    existing.filter(x => x.id !== id),
  );
}

function normalizeMediaDoc(
  id: string,
  raw: Record<string, unknown>,
  fallbackTenantId: string,
): WorkspaceMediaItem {
  const decoded = decodeFirestoreValue(raw) as Record<string, unknown>;
  const url = String(decoded.url || '');
  const sourceFileName = decoded.sourceFileName ? String(decoded.sourceFileName) : undefined;
  const mimeType = decoded.mimeType ? String(decoded.mimeType) : undefined;
  const fileFormat = String(
    decoded.fileFormat || detectMediaFormat(sourceFileName || url, mimeType),
  ).toUpperCase();
  const mediaTypeRaw = String(decoded.mediaType || '');
  const mediaType: WorkspaceMediaKind =
    mediaTypeRaw === 'image' ||
    mediaTypeRaw === 'video' ||
    mediaTypeRaw === 'audio' ||
    mediaTypeRaw === 'file'
      ? mediaTypeRaw
      : detectMediaKind(sourceFileName || url, mimeType, fileFormat);
  const isActive =
    typeof decoded.active === 'boolean'
      ? decoded.active
      : String(decoded.status || 'Active').toLowerCase() !== 'inactive';
  const fileSizeBytes = Math.max(0, Number(decoded.fileSizeBytes) || 0);
  const fileSizeLabel = String(
    decoded.fileSizeLabel || (fileSizeBytes > 0 ? formatMediaBytes(fileSizeBytes) : 'URL'),
  );
  const tags = Array.isArray(decoded.tags)
    ? decoded.tags.map(t => String(t || '').trim()).filter(Boolean)
    : [];

  return {
    id,
    tenantId: String(decoded.tenantId || fallbackTenantId),
    name: String(decoded.name || sourceFileName || id),
    mediaType,
    status: isActive ? 'Active' : 'Inactive',
    active: isActive,
    url: sessionBlobCache.get(id) && (!url || url.includes('/product-access?token=demo'))
      ? sessionBlobCache.get(id)!
      : url,
    ...(decoded.thumbnailUrl ? { thumbnailUrl: String(decoded.thumbnailUrl) } : {}),
    ...(decoded.storagePath ? { storagePath: String(decoded.storagePath) } : {}),
    ...(decoded.thumbnailStoragePath ? { thumbnailStoragePath: String(decoded.thumbnailStoragePath) } : {}),
    ...(sourceFileName ? { sourceFileName } : {}),
    ...(mimeType ? { mimeType } : {}),
    fileFormat,
    fileSizeBytes,
    fileSizeLabel,
    ...(decoded.dimensions ? { dimensions: String(decoded.dimensions) } : {}),
    ...(decoded.duration ? { duration: String(decoded.duration) } : {}),
    ...(typeof decoded.durationSeconds === 'number'
      ? { durationSeconds: decoded.durationSeconds }
      : {}),
    ...(decoded.category ? { category: String(decoded.category) } : {}),
    tags,
    ...(decoded.altText ? { altText: String(decoded.altText) } : {}),
    ...(decoded.description ? { description: String(decoded.description) } : {}),
    ...(decoded.isExternalUrl ? { isExternalUrl: Boolean(decoded.isExternalUrl) } : {}),
    ...(decoded.createdBy ? { createdBy: String(decoded.createdBy) } : {}),
    createdAt: decoded.createdAt,
    updatedAt: decoded.updatedAt ?? decoded.createdAt,
  };
}

async function probeClientMediaMetadata(
  file: File,
  kind: WorkspaceMediaKind,
): Promise<{ dimensions?: string; duration?: string; durationSeconds?: number }> {
  if (typeof window === 'undefined') return {};
  if (kind === 'image') {
    return new Promise(resolve => {
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      const cleanup = () => URL.revokeObjectURL(objUrl);
      const timer = window.setTimeout(() => {
        cleanup();
        resolve({});
      }, 3000);
      img.onload = () => {
        window.clearTimeout(timer);
        const dims =
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? `${img.naturalWidth} × ${img.naturalHeight}`
            : undefined;
        cleanup();
        resolve(dims ? { dimensions: dims } : {});
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        cleanup();
        resolve({});
      };
      img.src = objUrl;
    });
  }

  if (kind === 'video' || kind === 'audio') {
    return new Promise(resolve => {
      const objUrl = URL.createObjectURL(file);
      const el = document.createElement(kind);
      el.preload = 'metadata';
      const cleanup = () => {
        el.removeAttribute('src');
        URL.revokeObjectURL(objUrl);
      };
      const timer = window.setTimeout(() => {
        cleanup();
        resolve({});
      }, 4000);
      el.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
        const dims =
          kind === 'video' &&
          (el as HTMLVideoElement).videoWidth > 0 &&
          (el as HTMLVideoElement).videoHeight > 0
            ? `${(el as HTMLVideoElement).videoWidth} × ${(el as HTMLVideoElement).videoHeight}`
            : undefined;
        cleanup();
        resolve({
          ...(dims ? { dimensions: dims } : {}),
          ...(dur > 0
            ? { durationSeconds: Math.round(dur), duration: formatMediaDuration(dur) }
            : {}),
        });
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        cleanup();
        resolve({});
      };
      el.src = objUrl;
    });
  }

  return {};
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

const THUMB_MAX_EDGE = 480;
const THUMB_MIN_SOURCE_BYTES = 45 * 1024;
const THUMB_SUPPORTED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/bmp']);

/** Generates a lightweight preview thumbnail for newly uploaded raster images without mutating the original file. */
async function generateImagePreviewThumbnail(
  file: File,
): Promise<{ blob: Blob; contentType: string; ext: string } | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const mime = (file.type || '').toLowerCase();
  if (!THUMB_SUPPORTED_MIMES.has(mime) || file.size < THUMB_MIN_SOURCE_BYTES) return null;

  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement | null>(resolve => {
      const el = new Image();
      const timer = window.setTimeout(() => resolve(null), 4000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      el.decoding = 'async';
      el.src = objUrl;
    });
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
    if (maxDim <= THUMB_MAX_EDGE && file.size < 120 * 1024) return null;

    const scale = Math.min(1, THUMB_MAX_EDGE / maxDim);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    const toBlob = (type: string, quality: number) =>
      new Promise<Blob | null>(resolve => {
        try {
          canvas.toBlob(blob => resolve(blob), type, quality);
        } catch {
          resolve(null);
        }
      });

    let blob = await toBlob('image/webp', 0.78);
    let contentType = 'image/webp';
    let ext = 'webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await toBlob('image/jpeg', 0.8);
      contentType = 'image/jpeg';
      ext = 'jpg';
    }
    if (!blob || blob.size <= 0 || blob.size >= file.size * 0.85) return null;
    return { blob, contentType, ext };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function sanitizeStorageFileName(fileName: string): string {
  const clean = fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean.slice(-72) || 'asset';
}

function assertCanWriteMedia() {
  const authState = store.getState().auth;
  if (authState.user?.isTeamMember && /^viewer$/i.test(String(authState.user.teamRole || ''))) {
    throw new Error('Viewers have read-only access and cannot modify Media Storage.');
  }
}

export async function uploadWorkspaceMediaFile(
  file: File,
  options: {
    customName?: string;
    category?: string;
    tags?: string[];
    altText?: string;
    description?: string;
    active?: boolean;
    onProgress?: (percent: number) => void;
  } = {},
): Promise<WorkspaceMediaItem> {
  assertCanWriteMedia();
  if (!file || file.size <= 0) {
    throw new Error('Please choose a valid non-empty file.');
  }
  if (file.size > MAX_MEDIA_UPLOAD_BYTES) {
    throw new Error('File size exceeds the 100 MB maximum limit.');
  }

  await auth.authStateReady();
  const { tenantId, uid } = resolveActiveScope();
  if (auth.currentUser) {
    await auth.currentUser.getIdToken().catch(() => {});
  }

  const { deleteObject, getDownloadURL, ref, uploadBytes, uploadBytesResumable } =
    await loadStorageSdk();
  const id = `ms-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const safeName = sanitizeStorageFileName(file.name);
  const storagePath = `tenants/${tenantId}/commerce/media/${id}_${safeName}`;
  const target = ref(storage, storagePath);
  const contentType = file.type || 'application/octet-stream';
  const fileFormat = detectMediaFormat(file.name, file.type);
  const mediaType = detectMediaKind(file.name, file.type, fileFormat);

  const metaPromise = probeClientMediaMetadata(file, mediaType);
  const thumbPromise =
    mediaType === 'image'
      ? generateImagePreviewThumbnail(file).catch(() => null)
      : Promise.resolve(null);

  let downloadUrl = '';
  let thumbnailUrl = '';
  let thumbnailStoragePath = '';
  let persistedInCloudStorage = false;

  try {
    const uploadMetadata = { contentType, cacheControl: 'public, max-age=31536000, immutable' };
    const resumable = typeof uploadBytesResumable === 'function' ? uploadBytesResumable : null;
    if (resumable) {
      const task = resumable(target, file, uploadMetadata);
      await new Promise<void>((resolve, reject) =>
        task.on(
          'state_changed',
          snap => {
            const pct = Math.round(
              (snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100,
            );
            options.onProgress?.(pct);
          },
          reject,
          resolve,
        ),
      );
    } else {
      await uploadBytes(target, file, uploadMetadata);
      options.onProgress?.(100);
    }
    persistedInCloudStorage = true;

    try {
      downloadUrl = typeof getDownloadURL === 'function' ? await getDownloadURL(target) : '';
    } catch {
      const bucket = storage.app?.options?.storageBucket;
      if (bucket) {
        downloadUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(target.fullPath)}?alt=media`;
      }
    }
    if (!downloadUrl && storage.app?.options?.storageBucket) {
      downloadUrl = `https://firebasestorage.googleapis.com/v0/b/${storage.app.options.storageBucket}/o/${encodeURIComponent(target.fullPath)}?alt=media`;
    }
    if (downloadUrl.includes('/product-access?token=demo') && typeof window !== 'undefined') {
      const localObj = URL.createObjectURL(file);
      sessionBlobCache.set(id, localObj);
      downloadUrl = localObj;
    } else {
      // Best-effort lightweight thumbnail upload for fast card grids; never blocks or fails original upload.
      const thumb = await thumbPromise;
      if (thumb) {
        try {
          const thumbPath = `tenants/${tenantId}/commerce/media/thumbs/${id}_thumb.${thumb.ext}`;
          const thumbRef = ref(storage, thumbPath);
          await uploadBytes(thumbRef, thumb.blob, {
            contentType: thumb.contentType,
            cacheControl: 'public, max-age=31536000, immutable',
          });
          const resolvedThumbUrl =
            typeof getDownloadURL === 'function' ? await getDownloadURL(thumbRef) : '';
          if (resolvedThumbUrl && !resolvedThumbUrl.includes('/product-access?token=demo')) {
            thumbnailUrl = resolvedThumbUrl;
            thumbnailStoragePath = thumbPath;
          }
        } catch {
          /* ignore best-effort thumbnail errors */
        }
      }
    }
  } catch (err) {
    // Graceful inline fallback for small assets if cloud bucket is unreachable in local/offline env
    if (file.size <= 750 * 1024) {
      downloadUrl = await fileToDataUrl(file);
      options.onProgress?.(100);
    } else {
      throw new Error(sanitizeCloudMessage(backendError(err)));
    }
  }

  const probed = await metaPromise;
  const baseTitle = (
    options.customName?.trim() ||
    file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() ||
    file.name
  ).slice(0, 180);

  const isActive = options.active !== false;
  const nowIso = new Date().toISOString();

  const record: WorkspaceMediaItem = {
    id,
    tenantId,
    name: baseTitle,
    mediaType,
    status: isActive ? 'Active' : 'Inactive',
    active: isActive,
    url: downloadUrl,
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    ...(persistedInCloudStorage ? { storagePath } : {}),
    ...(thumbnailStoragePath ? { thumbnailStoragePath } : {}),
    sourceFileName: file.name.slice(0, 200),
    mimeType: contentType,
    fileFormat,
    fileSizeBytes: file.size,
    fileSizeLabel: formatMediaBytes(file.size),
    ...(probed.dimensions ? { dimensions: probed.dimensions } : {}),
    ...(probed.duration ? { duration: probed.duration } : {}),
    ...(probed.durationSeconds ? { durationSeconds: probed.durationSeconds } : {}),
    ...(options.category?.trim() ? { category: options.category.trim().slice(0, 80) } : {}),
    tags: (options.tags || [])
      .map(t => t.trim())
      .filter(Boolean)
      .slice(0, 15),
    ...(options.altText?.trim() ? { altText: options.altText.trim().slice(0, 240) } : {}),
    ...(options.description?.trim()
      ? { description: options.description.trim().slice(0, 1000) }
      : {}),
    isExternalUrl: false,
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'mediaStorage', id), {
      ...encodeFirestoreValue(record),
      tenantId,
      active: isActive,
      status: record.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    removeFallbackItem(tenantId, id);
  } catch (err) {
    if (persistedInCloudStorage) {
      await deleteObject(target).catch(() => {});
    }
    if (thumbnailStoragePath) {
      await deleteObject(ref(storage, thumbnailStoragePath)).catch(() => {});
    }
    throw new Error(sanitizeCloudMessage(backendError(err)));
  }

  return record;
}

export async function createWorkspaceMediaFromUrl(params: {
  url: string;
  name: string;
  mediaType?: WorkspaceMediaKind;
  category?: string;
  tags?: string[];
  altText?: string;
  description?: string;
  active?: boolean;
}): Promise<WorkspaceMediaItem> {
  assertCanWriteMedia();
  const rawUrl = (params.url || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Enter a valid HTTPS media or file URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS asset URLs are supported.');
  }

  await auth.authStateReady();
  const { tenantId, uid } = resolveActiveScope();

  const id = `ms-url-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const fileFormat = detectMediaFormat(parsed.href);
  const detectedKind = params.mediaType || detectMediaKind(parsed.href, undefined, fileFormat);
  const cleanName = (
    params.name.trim() ||
    decodeURIComponent(parsed.pathname.split('/').pop() || '')
      .replace(/\.[^.]+$/, '')
      .trim() ||
    'External Media Asset'
  ).slice(0, 180);
  const isActive = params.active !== false;
  const nowIso = new Date().toISOString();

  const record: WorkspaceMediaItem = {
    id,
    tenantId,
    name: cleanName,
    mediaType: detectedKind,
    status: isActive ? 'Active' : 'Inactive',
    active: isActive,
    url: parsed.href,
    sourceFileName: decodeURIComponent(parsed.pathname.split('/').pop() || cleanName).slice(0, 180),
    fileFormat,
    fileSizeBytes: 0,
    fileSizeLabel: 'URL',
    ...(params.category?.trim() ? { category: params.category.trim().slice(0, 80) } : {}),
    tags: (params.tags || [])
      .map(t => t.trim())
      .filter(Boolean)
      .slice(0, 15),
    ...(params.altText?.trim() ? { altText: params.altText.trim().slice(0, 240) } : {}),
    ...(params.description?.trim()
      ? { description: params.description.trim().slice(0, 1000) }
      : {}),
    isExternalUrl: true,
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'mediaStorage', id), {
      ...encodeFirestoreValue(record),
      tenantId,
      active: isActive,
      status: record.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    removeFallbackItem(tenantId, id);
  } catch (err) {
    throw new Error(sanitizeCloudMessage(backendError(err)));
  }

  return record;
}

export async function updateWorkspaceMediaItem(
  id: string,
  patch: {
    name?: string;
    category?: string;
    tags?: string[];
    altText?: string;
    description?: string;
    active?: boolean;
    mediaType?: WorkspaceMediaKind;
  },
): Promise<void> {
  assertCanWriteMedia();
  await auth.authStateReady();
  const { tenantId } = resolveActiveScope();

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.name !== undefined) {
    const cleanName = patch.name.trim().slice(0, 180);
    if (!cleanName) throw new Error('Media title cannot be empty.');
    payload.name = cleanName;
  }
  if (patch.category !== undefined) {
    payload.category = patch.category.trim().slice(0, 80);
  }
  if (patch.tags !== undefined) {
    payload.tags = patch.tags
      .map(t => t.trim())
      .filter(Boolean)
      .slice(0, 15);
  }
  if (patch.altText !== undefined) {
    payload.altText = patch.altText.trim().slice(0, 240);
  }
  if (patch.description !== undefined) {
    payload.description = patch.description.trim().slice(0, 1000);
  }
  if (patch.mediaType !== undefined) {
    payload.mediaType = patch.mediaType;
  }
  if (typeof patch.active === 'boolean') {
    payload.active = patch.active;
    payload.status = patch.active ? 'Active' : 'Inactive';
  }

  try {
    await setDoc(doc(db, 'tenants', tenantId, 'mediaStorage', id), payload, { merge: true });
    const fb = readFallbackItems(tenantId).find(x => x.id === id);
    if (fb) {
      upsertFallbackItem(tenantId, {
        ...fb,
        ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 180) } : {}),
        ...(patch.category !== undefined ? { category: patch.category.trim().slice(0, 80) } : {}),
        ...(patch.tags !== undefined
          ? { tags: patch.tags.map(t => t.trim()).filter(Boolean).slice(0, 15) }
          : {}),
        ...(patch.altText !== undefined ? { altText: patch.altText.trim().slice(0, 240) } : {}),
        ...(patch.description !== undefined
          ? { description: patch.description.trim().slice(0, 1000) }
          : {}),
        ...(patch.mediaType !== undefined ? { mediaType: patch.mediaType } : {}),
        ...(typeof patch.active === 'boolean'
          ? { active: patch.active, status: patch.active ? 'Active' : 'Inactive' }
          : {}),
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    throw new Error(sanitizeCloudMessage(backendError(err)));
  }
}

export async function toggleWorkspaceMediaActive(
  item: WorkspaceMediaItem,
  nextActive = !item.active,
): Promise<void> {
  assertCanWriteMedia();
  await updateWorkspaceMediaItem(item.id, { active: nextActive });
}

export async function deleteWorkspaceMediaItem(item: WorkspaceMediaItem): Promise<void> {
  assertCanWriteMedia();
  await auth.authStateReady();
  const { tenantId } = resolveActiveScope();

  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'mediaStorage', item.id));
  } catch (err) {
    throw new Error(sanitizeCloudMessage(backendError(err)));
  }

  removeFallbackItem(tenantId, item.id);
  const cachedBlob = sessionBlobCache.get(item.id);
  if (cachedBlob) {
    URL.revokeObjectURL(cachedBlob);
    sessionBlobCache.delete(item.id);
  }

  if (item.storagePath || item.thumbnailStoragePath) {
    const { deleteObject, ref } = await loadStorageSdk();
    if (item.storagePath) {
      await deleteObject(ref(storage, item.storagePath)).catch(() => {});
    }
    if (item.thumbnailStoragePath) {
      await deleteObject(ref(storage, item.thumbnailStoragePath)).catch(() => {});
    }
  }
}

export async function resolveMediaBlobForPreview(
  item: WorkspaceMediaItem,
): Promise<Blob | null> {
  if (item.storagePath) {
    try {
      const { getBlob, ref } = await loadStorageSdk();
      return await getBlob(ref(storage, item.storagePath));
    } catch {
      /* fallback to fetch */
    }
  }
  if (item.url) {
    try {
      const resp = await fetch(item.url);
      if (resp.ok) return await resp.blob();
    } catch {
      /* ignore CORS fetch restriction */
    }
  }
  return null;
}

export async function downloadWorkspaceMediaItem(item: WorkspaceMediaItem): Promise<void> {
  const fileName =
    item.sourceFileName ||
    `${item.name.replace(/[^a-zA-Z0-9._-\u0600-\u06FF ]+/g, '').trim() || 'media'}.${item.fileFormat.toLowerCase()}`;

  const blob = await resolveMediaBlobForPreview(item);
  if (blob) {
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
    return;
  }

  if (item.url) {
    const link = document.createElement('a');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

const MEDIA_META_SWR_PREFIX = 'gos.media.meta.v1:';
const MEDIA_META_SWR_TTL_MS = 15 * 60 * 1000;
const warmMediaCloudCache = new Map<string, WorkspaceMediaItem[]>();

interface SharedMediaScopeEntry {
  items: WorkspaceMediaItem[];
  loading: boolean;
  error: string;
  settled: boolean;
  listeners: Set<() => void>;
  unsub: (() => void) | null;
  settleTimer: number | null;
  fallbackGetDocsTimer: number | null;
  active: boolean;
}

const sharedMediaScopes = new Map<string, SharedMediaScopeEntry>();
const pendingSwrWrites = new Map<string, { kind: 'idle' | 'timeout'; id: number }>();

function cancelPendingSwrWrite(cacheScope: string) {
  const pending = pendingSwrWrites.get(cacheScope);
  if (!pending) return;
  pendingSwrWrites.delete(cacheScope);
  if (pending.kind === 'idle' && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(pending.id);
  } else if (typeof window !== 'undefined') {
    window.clearTimeout(pending.id);
  }
}

registerScopedCacheClearer(() => {
  for (const key of [...pendingSwrWrites.keys()]) {
    cancelPendingSwrWrite(key);
  }
  warmMediaCloudCache.clear();
  for (const entry of sharedMediaScopes.values()) {
    entry.active = false;
    if (entry.settleTimer !== null) {
      window.clearTimeout(entry.settleTimer);
      entry.settleTimer = null;
    }
    if (entry.fallbackGetDocsTimer !== null) {
      window.clearTimeout(entry.fallbackGetDocsTimer);
      entry.fallbackGetDocsTimer = null;
    }
    if (entry.unsub) {
      try { entry.unsub(); } catch { /* ignore */ }
      entry.unsub = null;
    }
  }
  sharedMediaScopes.clear();
});

function readWarmMediaMeta(cacheScope: string): WorkspaceMediaItem[] | undefined {
  if (!cacheScope) return undefined;
  const mem = warmMediaCloudCache.get(cacheScope);
  if (mem) return mem;
  try {
    if (typeof sessionStorage === 'undefined') return undefined;
    const raw = sessionStorage.getItem(`${MEDIA_META_SWR_PREFIX}${cacheScope}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { ts?: number; items?: WorkspaceMediaItem[] };
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > MEDIA_META_SWR_TTL_MS || !Array.isArray(parsed.items)) {
      return undefined;
    }
    warmMediaCloudCache.set(cacheScope, parsed.items);
    return parsed.items;
  } catch {
    return undefined;
  }
}

function writeWarmMediaMeta(cacheScope: string, items: WorkspaceMediaItem[]) {
  if (!cacheScope) return;
  warmMediaCloudCache.set(cacheScope, items);
  if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return;
  cancelPendingSwrWrite(cacheScope);
  const persist = () => {
    pendingSwrWrites.delete(cacheScope);
    try {
      const latest = warmMediaCloudCache.get(cacheScope);
      if (!latest) return;
      // Only persist lightweight metadata entries (skip large inline data: URIs).
      const compact = latest
        .filter(item => !(item.url && item.url.startsWith('data:') && item.url.length > 8192))
        .map(item =>
          item.thumbnailUrl && item.thumbnailUrl.startsWith('data:') && item.thumbnailUrl.length > 8192
            ? { ...item, thumbnailUrl: undefined }
            : item,
        );
      sessionStorage.setItem(`${MEDIA_META_SWR_PREFIX}${cacheScope}`, JSON.stringify({ ts: Date.now(), items: compact }));
    } catch {
      /* ignore storage quota errors */
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(persist, { timeout: 1500 });
    pendingSwrWrites.set(cacheScope, { kind: 'idle', id });
  } else {
    const id = window.setTimeout(persist, 0);
    pendingSwrWrites.set(cacheScope, { kind: 'timeout', id });
  }
}

function summarizeUrlForSig(url?: string): string {
  if (!url) return '';
  if (url.startsWith('data:') && url.length > 128) {
    return `data:${url.length}:${url.slice(0, 48)}:${url.slice(-24)}`;
  }
  return url;
}

function mediaListSignature(list: WorkspaceMediaItem[]): string {
  return list
    .map(i => `${i.id}|${i.name}|${i.active ? 1 : 0}|${summarizeUrlForSig(i.url)}|${summarizeUrlForSig(i.thumbnailUrl)}|${mediaTimestampToMillis(i.updatedAt || i.createdAt)}`)
    .join('\n');
}

function subscribeSharedMediaScope(
  cacheScope: string,
  tenantId: string,
  onChange: () => void,
): { entry: SharedMediaScopeEntry; release: () => void } {
  let entry = sharedMediaScopes.get(cacheScope);
  if (!entry) {
    const warm = readWarmMediaMeta(cacheScope);
    entry = {
      items: warm ?? [],
      loading: !warm,
      error: '',
      settled: Boolean(warm),
      listeners: new Set(),
      unsub: null,
      settleTimer: null,
      fallbackGetDocsTimer: null,
      active: true,
    };
    sharedMediaScopes.set(cacheScope, entry);

    const currentEntry = entry;
    let retriedAuth = false;
    let lastSig = warm ? mediaListSignature(warm) : '';
    const colRef = collection(db, 'tenants', tenantId, 'mediaStorage');
    const emit = () => {
      for (const fn of currentEntry.listeners) {
        try { fn(); } catch { /* ignore */ }
      }
    };
    const clearFallbackGetDocsTimer = () => {
      if (currentEntry.fallbackGetDocsTimer !== null) {
        window.clearTimeout(currentEntry.fallbackGetDocsTimer);
        currentEntry.fallbackGetDocsTimer = null;
      }
    };
    const applySnap = (docs: Array<{ id: string; data: () => Record<string, unknown> }>) => {
      if (!currentEntry.active) return;
      currentEntry.settled = true;
      clearFallbackGetDocsTimer();
      const list = docs.map(d => normalizeMediaDoc(d.id, d.data(), tenantId));
      list.sort(
        (a, b) =>
          mediaTimestampToMillis(b.updatedAt || b.createdAt) -
          mediaTimestampToMillis(a.updatedAt || a.createdAt),
      );
      const nextSig = mediaListSignature(list);
      const changed = nextSig !== lastSig || currentEntry.loading || Boolean(currentEntry.error);
      lastSig = nextSig;
      writeWarmMediaMeta(cacheScope, list);
      if (changed) {
        currentEntry.items = list;
        currentEntry.loading = false;
        currentEntry.error = '';
        emit();
      }
    };

    currentEntry.settleTimer = window.setTimeout(() => {
      if (!currentEntry.active || currentEntry.settled) return;
      currentEntry.settled = true;
      currentEntry.loading = false;
      emit();
    }, 4500);

    const attachListener = () => {
      if (!currentEntry.active) return;
      if (currentEntry.unsub) {
        currentEntry.unsub();
        currentEntry.unsub = null;
      }
      currentEntry.unsub = onSnapshot(
        colRef,
        snap => applySnap(snap.docs),
        err => {
          if (!currentEntry.active) return;
          const code = (err as { code?: string })?.code || '';
          if (code === 'permission-denied') {
            if (!retriedAuth && auth.currentUser) {
              retriedAuth = true;
              void auth.currentUser
                .getIdToken(true)
                .then(() => {
                  if (currentEntry.active) attachListener();
                })
                .catch(() => {
                  if (!currentEntry.active) return;
                  currentEntry.settled = true;
                  clearFallbackGetDocsTimer();
                  warmMediaCloudCache.set(cacheScope, []);
                  currentEntry.items = [];
                  currentEntry.loading = false;
                  currentEntry.error = '';
                  emit();
                });
              return;
            }
            currentEntry.settled = true;
            clearFallbackGetDocsTimer();
            warmMediaCloudCache.set(cacheScope, []);
            currentEntry.items = [];
            currentEntry.loading = false;
            currentEntry.error = '';
            emit();
            return;
          }
          currentEntry.settled = true;
          clearFallbackGetDocsTimer();
          currentEntry.error = sanitizeCloudMessage(backendError(err));
          currentEntry.loading = false;
          emit();
        },
      );
    };

    const readyPromise =
      typeof auth.authStateReady === 'function' ? auth.authStateReady() : Promise.resolve();
    void readyPromise
      .catch(() => {})
      .then(() => {
        if (!currentEntry.active) return;
        attachListener();
        if (!currentEntry.settled && typeof getDocs === 'function') {
          currentEntry.fallbackGetDocsTimer = window.setTimeout(() => {
            currentEntry.fallbackGetDocsTimer = null;
            if (!currentEntry.active || currentEntry.settled) return;
            void getDocs(colRef)
              .then(snap => {
                if (currentEntry.active && !currentEntry.settled) applySnap(snap.docs);
              })
              .catch(() => {});
          }, 2500);
        }
      });
  }

  entry.listeners.add(onChange);
  const current = entry;
  return {
    entry: current,
    release: () => {
      current.listeners.delete(onChange);
      if (current.listeners.size === 0) {
        current.active = false;
        if (current.settleTimer !== null) {
          window.clearTimeout(current.settleTimer);
          current.settleTimer = null;
        }
        if (current.fallbackGetDocsTimer !== null) {
          window.clearTimeout(current.fallbackGetDocsTimer);
          current.fallbackGetDocsTimer = null;
        }
        if (current.unsub) {
          try { current.unsub(); } catch { /* ignore */ }
          current.unsub = null;
        }
        if (sharedMediaScopes.get(cacheScope) === current) {
          sharedMediaScopes.delete(cacheScope);
        }
      }
    },
  };
}

export function useWorkspaceMediaStorage() {
  const authState = useSelector((s: RootState) => s.auth);
  const uid = authState.user?.id || '';
  const hasToken = Boolean(authState.token);
  const tenantId = authState.tenant?.id || (uid ? `workspace-${uid}` : '');
  const cacheScope = tenantId && uid ? `${tenantId}:${uid}` : '';

  const [cloudItems, setCloudItems] = useState<WorkspaceMediaItem[]>(
    () => (cacheScope ? readWarmMediaMeta(cacheScope) : undefined) ?? [],
  );
  const [fallbackItems, setFallbackItems] = useState<WorkspaceMediaItem[]>(() =>
    readFallbackItems(tenantId),
  );
  const initialFallbackTenantRef = useRef(tenantId);
  const [loading, setLoading] = useState<boolean>(
    () => Boolean(tenantId && uid && hasToken && !readWarmMediaMeta(cacheScope)),
  );
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (initialFallbackTenantRef.current !== tenantId) {
      initialFallbackTenantRef.current = tenantId;
      setFallbackItems(readFallbackItems(tenantId));
    }
    const syncFallback = () => setFallbackItems(readFallbackItems(tenantId));
    fallbackSubscribers.add(syncFallback);
    return () => {
      fallbackSubscribers.delete(syncFallback);
    };
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId || !uid || !hasToken) {
      setCloudItems([]);
      setLoading(false);
      setError('');
      return;
    }

    const syncFromEntry = (entry: SharedMediaScopeEntry) => {
      setCloudItems(entry.items);
      setLoading(entry.loading);
      setError(entry.error);
    };
    let handle: { entry: SharedMediaScopeEntry; release: () => void } | null = null;
    handle = subscribeSharedMediaScope(cacheScope, tenantId, () => {
      if (handle) syncFromEntry(handle.entry);
    });
    syncFromEntry(handle.entry);

    return () => {
      handle?.release();
      handle = null;
    };
  }, [cacheScope, tenantId, uid, hasToken]);

  const items = useMemo(() => {
    if (!fallbackItems.length) return cloudItems;
    if (!cloudItems.length) return fallbackItems;
    const byId = new Map<string, WorkspaceMediaItem>();
    for (const item of cloudItems) byId.set(item.id, item);
    for (const fb of fallbackItems) {
      if (!byId.has(fb.id)) byId.set(fb.id, fb);
    }
    return [...byId.values()].sort(
      (a, b) =>
        mediaTimestampToMillis(b.updatedAt || b.createdAt) -
        mediaTimestampToMillis(a.updatedAt || a.createdAt),
    );
  }, [cloudItems, fallbackItems]);

  const activeItems = useMemo(() => items.filter(item => item.active), [items]);

  const stats = useMemo<WorkspaceMediaStats>(() => {
    let activeCount = 0;
    let imageCount = 0;
    let videoCount = 0;
    let audioCount = 0;
    let fileCount = 0;
    let totalBytes = 0;

    for (const item of items) {
      if (item.active) activeCount += 1;
      if (item.mediaType === 'image') imageCount += 1;
      else if (item.mediaType === 'video') videoCount += 1;
      else if (item.mediaType === 'audio') audioCount += 1;
      else fileCount += 1;
      totalBytes += item.fileSizeBytes || 0;
    }

    return {
      totalCount: items.length,
      activeCount,
      inactiveCount: items.length - activeCount,
      imageCount,
      videoCount,
      audioCount,
      fileCount,
      totalBytes,
      totalSizeLabel: formatMediaBytes(totalBytes),
    };
  }, [items]);

  return {
    tenantId,
    items,
    activeItems,
    stats,
    loading,
    error,
  };
}
