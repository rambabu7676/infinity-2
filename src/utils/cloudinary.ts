/**
 * Cloudinary Media Integration Utility for Infinity App
 * 
 * Secure media storage for:
 * 1. Reels (Videos)
 * 2. Stories (Photos & Videos)
 * 3. Posts (Gallery Photos & Videos)
 * 
 * Security rule: NEVER expose CLOUDINARY_API_SECRET in frontend code.
 * Uses Unsigned Upload Presets for client-side uploads, or server-side /api/cloudinary proxy.
 */

import { auth } from '../firebase/config';

export const MAX_REEL_DURATION_SECONDS = 60;
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export interface CloudinaryUploadOptions {
  folder?: 'reels' | 'stories' | 'posts';
  resourceType?: 'auto' | 'video' | 'image';
  tags?: string[];
  maxDimension?: number; // e.g. 1080
  onProgress?: (percent: number) => void;
  timeoutMs?: number;
}

export interface CloudinaryUploadResult {
  publicId: string;
  secureUrl: string;
  optimizedUrl: string;
  thumbnailUrl: string;
  resourceType: 'video' | 'image';
  format: string;
  bytes: number;
  width: number;
  height: number;
  duration?: number;
  createdAt: string;
}

/**
 * Returns true for temporary browser-local or fake/simulated media URLs
 * that MUST NEVER be persisted to Firebase Firestore.
 */
export function isDisallowedLocalMediaUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:') ||
    trimmed.includes('infinity_sim_')
  );
}

/**
 * Strictly verifies that a URL is a real, HTTPS Cloudinary delivery URL.
 */
export function isValidCloudinaryMediaUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (isDisallowedLocalMediaUrl(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

// Read public client-side Cloudinary settings from env (NO API SECRET!)
export function getCloudinaryConfig(): { cloudName: string; uploadPreset: string } {
  const cloudName =
    (import.meta as any).env?.VITE_CLOUDINARY_CLOUD_NAME ||
    (typeof window !== 'undefined' ? (window as any).__INFINITY_CLOUDINARY_CLOUD_NAME : '') ||
    '';

  const uploadPreset =
    (import.meta as any).env?.VITE_CLOUDINARY_UPLOAD_PRESET ||
    (typeof window !== 'undefined' ? (window as any).__INFINITY_CLOUDINARY_UPLOAD_PRESET : '') ||
    '';

  return { cloudName, uploadPreset };
}

/**
 * Compress and resize images before upload
 * Resizes large camera photos down to max 1080x1920 keeping aspect ratio
 * and applies JPEG/WebP compression (quality 0.82)
 */
export async function compressImageBeforeUpload(
  file: File | Blob,
  maxWidth = 1080,
  maxHeight = 1920,
  quality = 0.82
): Promise<Blob> {
  // If not an image, return original
  if (file.type && !file.type.startsWith('image/')) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;

      // Check if resizing is needed
      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      } else if (file.size < 300 * 1024) {
        // Already under 300KB and within dimensions, no re-encoding needed
        resolve(file);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);

      // Determine output format
      const outputType = 'image/jpeg';
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size < file.size) {
            resolve(blob);
          } else {
            resolve(file);
          }
        },
        outputType,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export type NetworkSpeedTier = 'slow' | 'medium' | 'fast';

interface NetworkConnectionLike {
  effectiveType?: string;
  downlink?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface DeviceCapabilityProfile {
  isLowEndDevice: boolean;
  isMidDevice: boolean;
  prefersReducedData: boolean;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  effectiveViewportWidth: number;
}

const TIER_RANK: Record<NetworkSpeedTier, number> = {
  slow: 0,
  medium: 1,
  fast: 2,
};

const RANK_TO_TIER: Record<number, NetworkSpeedTier> = {
  0: 'slow',
  1: 'medium',
  2: 'fast',
};

// Session-level adaptive downgrade when real playback stalls occur repeatedly
let sessionTierCeiling: NetworkSpeedTier = 'fast';
let recentStallTimestamps: number[] = [];
const tierListeners = new Set<(tier: NetworkSpeedTier) => void>();

function getNavigatorConnection(): NetworkConnectionLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const nav = navigator as unknown as {
    connection?: NetworkConnectionLike;
    mozConnection?: NetworkConnectionLike;
    webkitConnection?: NetworkConnectionLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection;
}

export function getDeviceCapabilityProfile(): DeviceCapabilityProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isLowEndDevice: false,
      isMidDevice: false,
      prefersReducedData: false,
      effectiveViewportWidth: 1080,
    };
  }

  const nav = navigator as unknown as {
    deviceMemory?: number;
    hardwareConcurrency?: number;
  };
  const deviceMemory =
    typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : undefined;
  const hardwareConcurrency =
    typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : undefined;

  let prefersReducedData = false;
  try {
    prefersReducedData =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-data: reduce)').matches;
  } catch {
    prefersReducedData = false;
  }

  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
  const rawWidth = Math.round((window.innerWidth || 430) * dpr);
  const effectiveViewportWidth = Math.max(360, Math.min(rawWidth, 1080));

  const isLowEndDevice =
    (deviceMemory !== undefined && deviceMemory <= 2) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 2);

  const isMidDevice =
    !isLowEndDevice &&
    ((deviceMemory !== undefined && deviceMemory <= 4) ||
      (hardwareConcurrency !== undefined && hardwareConcurrency <= 4));

  return {
    isLowEndDevice,
    isMidDevice,
    prefersReducedData,
    deviceMemory,
    hardwareConcurrency,
    effectiveViewportWidth,
  };
}

function getRawNetworkTier(): NetworkSpeedTier {
  const conn = getNavigatorConnection();
  if (!conn) return 'fast';

  if (conn.saveData) return 'slow';

  const effectiveType = (conn.effectiveType || '').toLowerCase();
  const downlink = typeof conn.downlink === 'number' ? conn.downlink : undefined;

  if (effectiveType === 'slow-2g' || effectiveType === '2g') {
    return 'slow';
  }
  if (downlink !== undefined && downlink > 0 && downlink < 1.2) {
    return 'slow';
  }

  if (effectiveType === '3g' || (downlink !== undefined && downlink < 4.5)) {
    return 'medium';
  }

  return 'fast';
}

function notifyTierListeners(): void {
  const nextTier = getNetworkSpeedTier();
  tierListeners.forEach((listener) => {
    try {
      listener(nextTier);
    } catch {
      // ignore listener errors
    }
  });
}

/**
 * Detects effective Smart Data Saver tier combining:
 * 1) Network Information API (saveData, effectiveType, downlink)
 * 2) prefers-reduced-data media query
 * 3) Device hardware capability (RAM & CPU cores)
 * 4) Real playback stall ceiling for the current session
 */
export function getNetworkSpeedTier(): NetworkSpeedTier {
  const device = getDeviceCapabilityProfile();
  if (device.prefersReducedData) return 'slow';

  let tier = getRawNetworkTier();

  // Never overwhelm low-end devices with 1080p video streams
  if (device.isLowEndDevice) {
    tier = tier === 'fast' ? 'medium' : 'slow';
  } else if (device.isMidDevice && tier === 'fast' && device.effectiveViewportWidth <= 640) {
    tier = 'medium';
  }

  // Respect runtime stall-based downgrade ceiling
  if (TIER_RANK[tier] > TIER_RANK[sessionTierCeiling]) {
    tier = sessionTierCeiling;
  }

  return tier;
}

/**
 * Records a real video buffering stall. If >= 2 stalls occur within 12s,
 * automatically steps down the adaptive quality tier for smoother, lower-data playback.
 */
export function reportPlaybackStall(): NetworkSpeedTier {
  const now = Date.now();
  recentStallTimestamps = recentStallTimestamps.filter((ts) => now - ts < 12000);
  recentStallTimestamps.push(now);

  if (recentStallTimestamps.length >= 2) {
    recentStallTimestamps = [];
    const currentRank = TIER_RANK[getNetworkSpeedTier()];
    if (currentRank > 0) {
      sessionTierCeiling = RANK_TO_TIER[currentRank - 1];
      notifyTierListeners();
    }
  }

  return getNetworkSpeedTier();
}

export function subscribeToNetworkSpeedChange(
  onChange: (tier: NetworkSpeedTier) => void
): () => void {
  tierListeners.add(onChange);

  const conn = getNavigatorConnection();
  const handleNetworkChange = () => {
    // Reset stall ceiling when the user switches to a genuinely faster network
    const rawTier = getRawNetworkTier();
    if (rawTier === 'fast') {
      sessionTierCeiling = 'fast';
      recentStallTimestamps = [];
    }
    notifyTierListeners();
  };

  if (conn?.addEventListener) {
    conn.addEventListener('change', handleNetworkChange);
  }

  let reducedDataMql: MediaQueryList | null = null;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      reducedDataMql = window.matchMedia('(prefers-reduced-data: reduce)');
      reducedDataMql.addEventListener?.('change', handleNetworkChange);
    } catch {
      reducedDataMql = null;
    }
  }

  return () => {
    tierListeners.delete(onChange);
    if (conn?.removeEventListener) {
      conn.removeEventListener('change', handleNetworkChange);
    }
    reducedDataMql?.removeEventListener?.('change', handleNetworkChange);
  };
}

export function getAdaptiveQualityConfig(tier: NetworkSpeedTier = getNetworkSpeedTier()) {
  const device = getDeviceCapabilityProfile();
  const maxFastVideoWidth =
    device.effectiveViewportWidth <= 540
      ? 720
      : device.effectiveViewportWidth <= 800
      ? 720
      : 1080;

  if (tier === 'slow') {
    return {
      tier,
      videoWidth: 480,
      videoBitrate: '450k',
      imageWidth: 360,
      unsplashQuality: 55,
      cloudinaryQuality: 'auto:low' as const,
      preload: 'metadata' as const,
      hlsStartLevel: 0,
      hlsMaxHeight: 480,
      hlsMaxBufferLength: 10,
      hlsMaxMaxBufferLength: 20,
      hlsEwmaDefaultEstimate: 450_000,
    };
  }
  if (tier === 'medium') {
    return {
      tier,
      videoWidth: 720,
      videoBitrate: '1100k',
      imageWidth: 540,
      unsplashQuality: 70,
      cloudinaryQuality: 'auto:eco' as const,
      preload: 'metadata' as const,
      hlsStartLevel: -1,
      hlsMaxHeight: 720,
      hlsMaxBufferLength: 18,
      hlsMaxMaxBufferLength: 32,
      hlsEwmaDefaultEstimate: 1_500_000,
    };
  }
  return {
    tier,
    videoWidth: maxFastVideoWidth,
    videoBitrate: maxFastVideoWidth <= 720 ? '1800k' : undefined,
    imageWidth: 720,
    unsplashQuality: 85,
    cloudinaryQuality: 'auto' as const,
    preload: 'auto' as const,
    hlsStartLevel: -1,
    hlsMaxHeight: maxFastVideoWidth,
    hlsMaxBufferLength: 28,
    hlsMaxMaxBufferLength: 45,
    hlsEwmaDefaultEstimate: 5_000_000,
  };
}

const CLOUDINARY_TRANSFORM_SEGMENT_RE =
  /^(?:(?:f|q|w|h|c|br|so|eo|du|ar|dpr|vc|ac|fl|e|l|g|sp)_[^,/]+)(?:,(?:f|q|w|h|c|br|so|eo|du|ar|dpr|vc|ac|fl|e|l|g|sp)_[^,/]+)*$/;

function applyCloudinaryTransform(url: string, transforms: string): string {
  const uploadMarker = '/upload/';
  const uploadIdx = url.indexOf(uploadMarker);
  if (uploadIdx === -1) return url;

  const prefix = url.slice(0, uploadIdx + uploadMarker.length);
  const rest = url.slice(uploadIdx + uploadMarker.length);
  const slashIdx = rest.indexOf('/');

  if (slashIdx !== -1) {
    const firstSegment = rest.slice(0, slashIdx);
    if (CLOUDINARY_TRANSFORM_SEGMENT_RE.test(firstSegment)) {
      return `${prefix}${transforms}${rest.slice(slashIdx)}`;
    }
  }

  return `${prefix}${transforms}/${rest}`;
}

function stripCloudinaryTransforms(url: string): string {
  const uploadMarker = '/upload/';
  const uploadIdx = url.indexOf(uploadMarker);
  if (uploadIdx === -1) return url;

  const prefix = url.slice(0, uploadIdx + uploadMarker.length);
  const rest = url.slice(uploadIdx + uploadMarker.length);
  const slashIdx = rest.indexOf('/');

  if (slashIdx !== -1) {
    const firstSegment = rest.slice(0, slashIdx);
    if (CLOUDINARY_TRANSFORM_SEGMENT_RE.test(firstSegment)) {
      return `${prefix}${rest.slice(slashIdx + 1)}`;
    }
  }
  return url;
}

/**
 * Returns a stable cache key for a Cloudinary video URL ignoring transform segments & extension.
 */
export function getCloudinaryBaseVideoKey(videoUrl: string): string {
  if (!videoUrl || !videoUrl.includes('res.cloudinary.com')) return videoUrl;
  const withoutQuery = videoUrl.split('?')[0];
  return stripCloudinaryTransforms(withoutQuery).replace(/\.[^/.]+$/, '');
}

/**
 * Generates Cloudinary Adaptive Bitrate Streaming (HLS .m3u8) URL using `sp_auto`.
 * Returns null if the URL is not a Cloudinary video URL.
 */
export function getCloudinaryAbrHlsUrl(videoUrl: string): string | null {
  if (!videoUrl || typeof videoUrl !== 'string') return null;
  if (!videoUrl.includes('res.cloudinary.com') || !videoUrl.includes('/video/upload/')) {
    return null;
  }
  const withoutQuery = videoUrl.split('?')[0];
  if (withoutQuery.toLowerCase().endsWith('.m3u8')) {
    return withoutQuery;
  }
  const cleanAssetUrl = withoutQuery.replace(/\.[^/.]+$/, '.m3u8');
  return applyCloudinaryTransform(cleanAssetUrl, 'sp_auto');
}

const CANONICAL_IMAGE_WIDTHS = [96, 160, 240, 360, 480, 540, 720, 1080] as const;

export type ImageSizePreset = 'avatar' | 'thumb' | 'grid' | 'full';

const IMAGE_PRESET_WIDTHS: Record<ImageSizePreset, readonly number[]> = {
  avatar: [96, 160, 240],
  thumb: [240, 360, 540],
  grid: [240, 360, 540, 720],
  full: [480, 720, 1080],
};

const IMAGE_PRESET_DEFAULT_SIZES: Record<ImageSizePreset, string> = {
  avatar: '64px',
  thumb: '120px',
  grid: '(max-width: 480px) 34vw, 180px',
  full: '(max-width: 480px) 100vw, 430px',
};

const IMAGE_PROPS_CACHE_MAX = 400;
const imagePropsCache = new Map<string, ResponsiveImageProps>();

export interface ResponsiveImageProps {
  src: string;
  srcSet?: string;
  sizes?: string;
}

function snapToCanonicalImageWidth(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 540;
  for (const bucket of CANONICAL_IMAGE_WIDTHS) {
    if (width <= bucket) return bucket;
  }
  return CANONICAL_IMAGE_WIDTHS[CANONICAL_IMAGE_WIDTHS.length - 1];
}

function getPresetWidthsForTier(
  preset: ImageSizePreset,
  tier: NetworkSpeedTier
): readonly number[] {
  if (tier === 'slow') {
    if (preset === 'avatar') return [96, 160];
    if (preset === 'thumb') return [240, 360];
    if (preset === 'grid') return [240, 360];
    return [360, 480];
  }
  if (tier === 'medium') {
    if (preset === 'avatar') return [96, 160];
    if (preset === 'thumb') return [240, 360];
    if (preset === 'grid') return [240, 360, 540];
    return [480, 720];
  }
  return IMAGE_PRESET_WIDTHS[preset];
}

/**
 * Optimizes Cloudinary URL with f_auto, q_auto (auto:low / auto:eco / auto) and network/device-adaptive dimensions
 */
export function getOptimizedCloudinaryUrl(
  url: string,
  options?: {
    resourceType?: 'video' | 'image';
    width?: number;
    height?: number;
    crop?: 'limit' | 'fill' | 'scale';
    networkTier?: NetworkSpeedTier;
  }
): string {
  if (!url || typeof url !== 'string') return url;

  // Only apply to Cloudinary delivery URLs
  if (!url.includes('res.cloudinary.com')) {
    return url;
  }

  const resourceType =
    options?.resourceType || (url.includes('/video/upload/') ? 'video' : 'image');
  const adaptive = getAdaptiveQualityConfig(options?.networkTier);
  const rawWidth =
    options?.width || (resourceType === 'video' ? adaptive.videoWidth : adaptive.imageWidth);
  const width = resourceType === 'image' ? snapToCanonicalImageWidth(rawWidth) : rawWidth;
  const crop = options?.crop || 'limit';

  // Always preserve q_auto family (q_auto:low / q_auto:eco / q_auto) and deterministic transform order for CDN cache hits
  const transformParts = [
    'f_auto',
    `q_${adaptive.cloudinaryQuality}`,
    `w_${width}`,
    `c_${crop}`,
  ];
  if (resourceType === 'video' && adaptive.videoBitrate) {
    transformParts.push(`br_${adaptive.videoBitrate}`);
  }

  const cleanUrl = url.split('?')[0];
  const normalizedUrl =
    resourceType === 'video' && cleanUrl.toLowerCase().endsWith('.m3u8')
      ? cleanUrl.replace(/\.m3u8$/i, '.mp4')
      : cleanUrl;

  return applyCloudinaryTransform(normalizedUrl, transformParts.join(','));
}

/**
 * Generate video poster thumbnail URL using Cloudinary with q_auto
 */
export function getCloudinaryVideoThumbnailUrl(
  videoUrl: string,
  width?: number,
  networkTier?: NetworkSpeedTier
): string {
  if (!videoUrl || !videoUrl.includes('res.cloudinary.com')) {
    return videoUrl;
  }

  const adaptive = getAdaptiveQualityConfig(networkTier);
  const resolvedWidth = snapToCanonicalImageWidth(width || adaptive.imageWidth);

  // Replace file extension with .jpg and add auto frame selection so_auto + q_auto
  const cleanUrl = videoUrl.split('?')[0].replace(/\.[^/.]+$/, '.jpg');
  const transforms = `f_auto,q_${adaptive.cloudinaryQuality},w_${resolvedWidth},c_limit,so_auto`;

  return applyCloudinaryTransform(cleanUrl, transforms);
}

/**
 * Returns adaptive progressive video URL according to current internet speed & device
 * (Cloudinary links always preserve q_auto with adaptive resolution/bitrate)
 */
export function getAdaptiveVideoUrl(
  videoUrl: string,
  networkTier?: NetworkSpeedTier
): string {
  if (!videoUrl || typeof videoUrl !== 'string') return videoUrl;

  if (videoUrl.includes('res.cloudinary.com')) {
    return getOptimizedCloudinaryUrl(videoUrl, {
      resourceType: 'video',
      networkTier,
    });
  }

  return videoUrl;
}

/**
 * Returns lightweight thumbnail URL adapted to current internet speed
 */
export function getAdaptiveThumbnailUrl(
  posterOrVideoUrl: string,
  networkTier?: NetworkSpeedTier
): string {
  if (!posterOrVideoUrl || typeof posterOrVideoUrl !== 'string') return posterOrVideoUrl;

  const adaptive = getAdaptiveQualityConfig(networkTier);

  if (posterOrVideoUrl.includes('res.cloudinary.com')) {
    if (posterOrVideoUrl.includes('/video/upload/')) {
      return getCloudinaryVideoThumbnailUrl(posterOrVideoUrl, adaptive.imageWidth, adaptive.tier);
    }
    return getOptimizedCloudinaryUrl(posterOrVideoUrl, {
      resourceType: 'image',
      width: adaptive.imageWidth,
      networkTier: adaptive.tier,
    });
  }

  if (posterOrVideoUrl.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(posterOrVideoUrl);
      const snappedW = snapToCanonicalImageWidth(adaptive.imageWidth);
      parsed.searchParams.set('w', String(snappedW));
      parsed.searchParams.set('q', String(adaptive.unsplashQuality));
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'max');
      return parsed.toString();
    } catch {
      return posterOrVideoUrl;
    }
  }

  return posterOrVideoUrl;
}

function buildOptimizedImageUrlAtWidth(
  rawUrl: string,
  width: number,
  tier: NetworkSpeedTier
): string {
  const adaptive = getAdaptiveQualityConfig(tier);
  if (rawUrl.includes('res.cloudinary.com')) {
    if (rawUrl.includes('/video/upload/')) {
      return getCloudinaryVideoThumbnailUrl(rawUrl, width, tier);
    }
    return getOptimizedCloudinaryUrl(rawUrl, {
      resourceType: 'image',
      width,
      networkTier: tier,
    });
  }

  if (rawUrl.includes('images.unsplash.com')) {
    try {
      const parsed = new URL(rawUrl);
      parsed.searchParams.set('w', String(width));
      parsed.searchParams.set('q', String(adaptive.unsplashQuality));
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'max');
      return parsed.toString();
    } catch {
      return rawUrl;
    }
  }

  return rawUrl;
}

/**
 * Generates deterministic, CDN-cache-friendly responsive image attributes (`src`, `srcSet`, `sizes`)
 * for Cloudinary and Unsplash media while leaving local/SVG/external URLs untouched.
 */
export function getResponsiveImageProps(
  url: string,
  options?: {
    preset?: ImageSizePreset;
    sizes?: string;
    networkTier?: NetworkSpeedTier;
  }
): ResponsiveImageProps {
  if (!url || typeof url !== 'string') {
    return { src: '' };
  }

  const trimmed = url.trim();
  if (
    !trimmed ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:') ||
    trimmed.toLowerCase().includes('.svg')
  ) {
    return { src: trimmed };
  }

  const isOptimizable =
    trimmed.includes('res.cloudinary.com') || trimmed.includes('images.unsplash.com');
  if (!isOptimizable) {
    return { src: trimmed };
  }

  const preset = options?.preset || 'grid';
  const tier = options?.networkTier || getNetworkSpeedTier();
  const sizes = options?.sizes || IMAGE_PRESET_DEFAULT_SIZES[preset];
  const cacheKey = `${tier}|${preset}|${sizes}|${trimmed}`;

  const cached = imagePropsCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const widths = getPresetWidthsForTier(preset, tier);
  const srcSet = widths
    .map((w) => `${buildOptimizedImageUrlAtWidth(trimmed, w, tier)} ${w}w`)
    .join(', ');
  const defaultWidth = widths[Math.min(widths.length - 1, preset === 'grid' && tier === 'fast' ? 2 : widths.length - 1)];
  const src = buildOptimizedImageUrlAtWidth(trimmed, defaultWidth, tier);

  const result: ResponsiveImageProps = { src, srcSet, sizes };
  if (imagePropsCache.size >= IMAGE_PROPS_CACHE_MAX) {
    const oldestKey = imagePropsCache.keys().next().value;
    if (oldestKey) {
      imagePropsCache.delete(oldestKey);
    }
  }
  imagePropsCache.set(cacheKey, result);
  return result;
}

export function getVideoTooLargeMessage(isHi: boolean): string {
  return isHi
    ? 'वीडियो बहुत बड़ा है, 60 सेकंड या 50 MB से छोटा चुनें'
    : 'Video is too large, please choose a file under 60 seconds and 50 MB';
}

export function formatUploadErrorMessage(err: unknown, isHi: boolean): string {
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = rawMessage.toLowerCase();

  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    lower.includes('offline') ||
    lower.includes('internet')
  ) {
    return isHi
      ? 'इंटरनेट कनेक्शन नहीं है। कृपया नेटवर्क जांचकर दोबारा कोशिश करें।'
      : 'No internet connection. Please check your network and try again.';
  }

  if (lower.includes('timeout') || lower.includes('timed out')) {
    return isHi
      ? 'अपलोड में बहुत ज़्यादा समय लग गया (टाइमआउट)। कृपया बेहतर नेटवर्क में दोबारा कोशिश करें।'
      : 'Upload timed out due to a slow connection. Please try again.';
  }

  if (
    lower.includes('too large') ||
    lower.includes('file size') ||
    lower.includes('413') ||
    lower.includes('50 mb') ||
    lower.includes('60 सेकंड')
  ) {
    return getVideoTooLargeMessage(isHi);
  }

  if (lower.includes('network_error') || lower.includes('failed to fetch')) {
    return isHi
      ? 'नेटवर्क गड़बड़ी के कारण अपलोड पूरा नहीं हो सका। कृपया इंटरनेट जांचकर दोबारा कोशिश करें।'
      : 'Network error prevented the upload from completing. Please check your connection and try again.';
  }

  if (lower.includes('aborted')) {
    return isHi ? 'अपलोड रद्द कर दिया गया।' : 'Upload was cancelled.';
  }

  if (
    lower.includes('authentication') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid or expired') ||
    lower.includes('id token') ||
    lower.includes('please log in') ||
    lower.includes('401')
  ) {
    return isHi
      ? 'मीडिया अपलोड करने के लिए कृपया दोबारा लॉगिन करें।'
      : 'Please log in again to upload media.';
  }

  if (
    lower.includes('not configured') ||
    lower.includes('unavailable') ||
    lower.includes('valid cloudinary')
  ) {
    return isHi
      ? 'Cloudinary अपलोड सेवा उपलब्ध नहीं है। कोई गलत या लोकल URL सेव नहीं किया गया।'
      : 'Cloudinary upload service is unavailable. No local or invalid URL was saved.';
  }

  if (rawMessage.trim()) {
    return isHi
      ? `अपलोड फ़ेल हुआ: ${rawMessage.trim()}`
      : `Upload failed: ${rawMessage.trim()}`;
  }

  return isHi
    ? 'अपलोड फ़ेल हो गया। कृपया कुछ देर बाद दोबारा कोशिश करें।'
    : 'Upload failed. Please try again in a moment.';
}

export function readVideoDurationSeconds(fileOrBlob: File | Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(fileOrBlob);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      URL.revokeObjectURL(objectUrl);
    };

    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error('Could not read video duration'));
    }, 8000);

    video.onloadedmetadata = () => {
      window.clearTimeout(timeoutId);
      const duration = video.duration;
      cleanup();
      resolve(duration);
    };

    video.onerror = () => {
      window.clearTimeout(timeoutId);
      cleanup();
      reject(new Error('Invalid or unreadable video file'));
    };

    video.src = objectUrl;
  });
}

interface XhrUploadResult {
  status: number;
  responseText: string;
}

function postFormDataWithProgress(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
  timeoutMs = 120000,
  headers?: Record<string, string>
): Promise<XhrUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;

    if (headers) {
      for (const [key, value] of Object.entries(headers)) {
        xhr.setRequestHeader(key, value);
      }
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.max(1, Math.round((event.loaded / event.total) * 100)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      resolve({
        status: xhr.status,
        responseText: xhr.responseText || '',
      });
    };

    xhr.onerror = () => {
      reject(
        new Error(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'Upload offline'
            : 'network_error'
        )
      );
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out'));
    };

    xhr.onabort = () => {
      reject(new Error('Upload aborted'));
    };

    xhr.send(formData);
  });
}

function parseErrorResponse(responseText: string, status: number): string {
  if (!responseText) return `HTTP ${status}`;
  try {
    const parsed = JSON.parse(responseText);
    const msg = parsed?.error?.message || parsed?.error || parsed?.message;
    if (typeof msg === 'string' && msg.trim()) {
      return msg.trim();
    }
  } catch {
    // Plain text error response
  }
  return responseText.slice(0, 200);
}

/**
 * Main Upload Function to Cloudinary:
 * Uploads media (Reel video, Story photo/video, or Post photo/video)
 *
 * Rules strictly followed:
 * - Never exposes API Secret on client
 * - Compresses images before upload
 * - Enforces 50 MB max video size before sending bytes
 * - Reports real upload progress (0-100%) via onProgress callback
 * - Throws clear descriptive errors on offline/network/server failures
 * - Automatically produces f_auto,q_auto optimized delivery URLs
 */
export async function uploadMediaToCloudinary(
  fileOrBlob: File | Blob,
  options: CloudinaryUploadOptions = {}
): Promise<CloudinaryUploadResult> {
  const { onProgress, timeoutMs = 120000 } = options;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Upload offline');
  }

  const isVideo = fileOrBlob.type?.startsWith('video/') || options.resourceType === 'video';
  const resourceType = isVideo ? 'video' : 'image';
  const folder = options.folder ? `infinity_app/${options.folder}` : 'infinity_app';

  if (isVideo && fileOrBlob.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error('File size exceeds 50 MB limit');
  }

  onProgress?.(2);

  // 1. Compress image client-side if it's an image
  let uploadPayload: Blob = fileOrBlob;
  if (!isVideo) {
    uploadPayload = await compressImageBeforeUpload(
      fileOrBlob,
      options.maxDimension || 1080,
      1920,
      0.82
    );
  }

  onProgress?.(5);

  const { cloudName, uploadPreset } = getCloudinaryConfig();

  // Enforce Firebase Authentication before uploading media
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    throw new Error('Authentication required. Please log in to upload media.');
  }

  let firebaseIdToken = '';
  try {
    firebaseIdToken = await currentUser.getIdToken();
  } catch {
    throw new Error('Authentication required. Please log in again to upload media.');
  }
  if (!firebaseIdToken) {
    throw new Error('Authentication required. Missing Firebase ID token.');
  }

  // Try Server-Side Proxy First if available (verifies Firebase ID token on server)
  let serverNotConfigured = false;
  let authRejected = false;
  try {
    const formData = new FormData();
    formData.append('file', uploadPayload);
    formData.append('resource_type', resourceType);
    formData.append('folder', folder);

    const serverRes = await postFormDataWithProgress(
      '/api/cloudinary/upload',
      formData,
      onProgress,
      timeoutMs,
      { Authorization: `Bearer ${firebaseIdToken}` }
    );

    if (serverRes.status >= 200 && serverRes.status < 300) {
      const data = JSON.parse(serverRes.responseText || '{}');
      if (data.secure_url) {
        if (!data.secure_url || !isValidCloudinaryMediaUrl(data.secure_url) || !data.public_id) {
          throw new Error('Cloudinary did not return a valid media URL');
        }
        onProgress?.(100);
        const optimized = getOptimizedCloudinaryUrl(data.secure_url, { resourceType });
        const thumb =
          resourceType === 'video'
            ? getCloudinaryVideoThumbnailUrl(data.secure_url)
            : getOptimizedCloudinaryUrl(data.secure_url, { width: 480 });

        return {
          publicId: data.public_id,
          secureUrl: data.secure_url,
          optimizedUrl: optimized,
          thumbnailUrl: thumb,
          resourceType,
          format: data.format || (isVideo ? 'mp4' : 'jpg'),
          bytes: data.bytes || uploadPayload.size,
          width: data.width || 1080,
          height: data.height || 1920,
          duration: data.duration,
          createdAt: data.created_at || new Date().toISOString(),
        };
      }
      throw new Error('Cloudinary did not return a valid media URL');
    }

    const errMsg = parseErrorResponse(serverRes.responseText, serverRes.status);
    if (serverRes.status === 401 || serverRes.status === 403 || serverRes.status === 503) {
      authRejected = true;
      throw new Error(errMsg || 'Authentication required. Please log in again to upload media.');
    } else if (serverRes.status === 400 && errMsg.toLowerCase().includes('not configured')) {
      serverNotConfigured = true;
    } else if (serverRes.status === 404) {
      // Proxy route absent (static preview)
      serverNotConfigured = true;
    } else {
      throw new Error(errMsg);
    }
  } catch (err) {
    if (authRejected) {
      throw err;
    }
    if (!serverNotConfigured) {
      // Only fall back to direct Cloudinary upload if server route wasn't reached AND client credentials exist
      if (!(cloudName && uploadPreset)) {
        throw err;
      }
    }
  }

  // 2. Direct Unsigned Upload to Cloudinary API (NO API SECRET REQUIRED, real Cloudinary only)
  if (cloudName && uploadPreset) {
    const formData = new FormData();
    formData.append('file', uploadPayload);
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', folder);

    const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;

    const response = await postFormDataWithProgress(uploadUrl, formData, onProgress, timeoutMs);

    if (response.status < 200 || response.status >= 300) {
      const parsedMessage = parseErrorResponse(response.responseText, response.status);
      throw new Error(parsedMessage);
    }

    const data = JSON.parse(response.responseText || '{}');
    if (!data.secure_url || !isValidCloudinaryMediaUrl(data.secure_url) || !data.public_id) {
      throw new Error('Cloudinary did not return a valid media URL');
    }

    onProgress?.(100);

    const optimized = getOptimizedCloudinaryUrl(data.secure_url, { resourceType });
    const thumb =
      resourceType === 'video'
        ? getCloudinaryVideoThumbnailUrl(data.secure_url)
        : getOptimizedCloudinaryUrl(data.secure_url, { width: 480 });

    return {
      publicId: data.public_id,
      secureUrl: data.secure_url,
      optimizedUrl: optimized,
      thumbnailUrl: thumb,
      resourceType,
      format: data.format,
      bytes: data.bytes,
      width: data.width,
      height: data.height,
      duration: data.duration,
      createdAt: data.created_at,
    };
  }

  // No local blob or simulated URL fallback allowed — fail explicitly so Firebase never saves invalid URLs
  throw new Error('Cloudinary upload service is not configured or unavailable.');
}

export interface SafeCloudinaryDeleteResponse {
  deleted: boolean;
  status:
    | 'kept'
    | 'pending_backup'
    | 'blocked_shared_ref'
    | 'blocked_no_secret'
    | 'verified_deleted'
    | 'failed';
  message?: string;
  error?: string;
}

/**
 * Requests a verified, backup-gated deletion from Cloudinary via our authenticated backend.
 * Never deletes a Cloudinary file without a valid Firebase ID token, matching ownerUid,
 * backup verification, and confirmation that no other active content references it.
 */
export async function requestSafeCloudinaryDelete(params: {
  publicId: string;
  resourceType: 'image' | 'video';
  ownerUid: string;
  backupVerified: boolean;
  sharedRefFound: boolean;
}): Promise<SafeCloudinaryDeleteResponse> {
  if (!params.backupVerified) {
    return {
      deleted: false,
      status: 'pending_backup',
      message: 'Verified backup missing; Cloudinary file was kept safe.',
    };
  }
  if (params.sharedRefFound) {
    return {
      deleted: false,
      status: 'blocked_shared_ref',
      message: 'Media is still referenced elsewhere; Cloudinary file was kept safe.',
    };
  }
  if (!params.publicId || !params.publicId.startsWith('infinity_app/')) {
    return {
      deleted: false,
      status: 'kept',
      message: 'Non-managed media URL; Cloudinary file was not touched.',
    };
  }

  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous || currentUser.uid !== params.ownerUid) {
    return {
      deleted: false,
      status: 'failed',
      error: 'Authentication required to delete media.',
    };
  }

  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/cloudinary/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<SafeCloudinaryDeleteResponse>;
    if (!res.ok) {
      return {
        deleted: false,
        status: data.status || 'failed',
        error: data.error || `HTTP ${res.status}`,
      };
    }

    return {
      deleted: Boolean(data.deleted),
      status: data.status || (data.deleted ? 'verified_deleted' : 'blocked_no_secret'),
      message: data.message,
      error: data.error,
    };
  } catch (err) {
    return {
      deleted: false,
      status: 'failed',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
