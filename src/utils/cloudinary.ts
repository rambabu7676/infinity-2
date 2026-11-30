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

function getNavigatorConnection(): NetworkConnectionLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const nav = navigator as unknown as {
    connection?: NetworkConnectionLike;
    mozConnection?: NetworkConnectionLike;
    webkitConnection?: NetworkConnectionLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection;
}

/**
 * Detects current internet speed tier using Network Information API
 */
export function getNetworkSpeedTier(): NetworkSpeedTier {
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

export function subscribeToNetworkSpeedChange(
  onChange: (tier: NetworkSpeedTier) => void
): () => void {
  const conn = getNavigatorConnection();
  if (!conn?.addEventListener || !conn?.removeEventListener) {
    return () => {};
  }

  const handleChange = () => {
    onChange(getNetworkSpeedTier());
  };

  conn.addEventListener('change', handleChange);
  return () => {
    conn.removeEventListener?.('change', handleChange);
  };
}

export function getAdaptiveQualityConfig(tier: NetworkSpeedTier = getNetworkSpeedTier()) {
  if (tier === 'slow') {
    return {
      tier,
      videoWidth: 480,
      videoBitrate: '500k',
      imageWidth: 360,
      unsplashQuality: 55,
      cloudinaryQuality: 'auto' as const,
    };
  }
  if (tier === 'medium') {
    return {
      tier,
      videoWidth: 720,
      videoBitrate: '1200k',
      imageWidth: 540,
      unsplashQuality: 70,
      cloudinaryQuality: 'auto' as const,
    };
  }
  return {
    tier,
    videoWidth: 1080,
    videoBitrate: undefined,
    imageWidth: 720,
    unsplashQuality: 85,
    cloudinaryQuality: 'auto' as const,
  };
}

const CLOUDINARY_TRANSFORM_SEGMENT_RE =
  /^(?:(?:f|q|w|h|c|br|so|eo|du|ar|dpr|vc|ac|fl|e|l|g)_[^,/]+)(?:,(?:f|q|w|h|c|br|so|eo|du|ar|dpr|vc|ac|fl|e|l|g)_[^,/]+)*$/;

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

/**
 * Optimizes Cloudinary URL with f_auto, q_auto and network-adaptive dimensions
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
  const width =
    options?.width || (resourceType === 'video' ? adaptive.videoWidth : adaptive.imageWidth);
  const crop = options?.crop || 'limit';

  // Always keep quality 'auto' (q_auto) in Cloudinary URLs, adjusting resolution/bitrate by speed
  const transformParts = [
    'f_auto',
    `q_${adaptive.cloudinaryQuality}`,
    `w_${width}`,
    `c_${crop}`,
  ];
  if (resourceType === 'video' && adaptive.videoBitrate) {
    transformParts.push(`br_${adaptive.videoBitrate}`);
  }

  return applyCloudinaryTransform(url, transformParts.join(','));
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
  const resolvedWidth = width || adaptive.imageWidth;

  // Replace file extension with .jpg and add auto frame selection so_auto + q_auto
  const cleanUrl = videoUrl.replace(/\.[^/.]+$/, '.jpg');
  const transforms = `f_auto,q_auto,w_${resolvedWidth},c_limit,so_auto`;

  return applyCloudinaryTransform(cleanUrl, transforms);
}

/**
 * Returns adaptive video URL according to current internet speed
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
      parsed.searchParams.set('w', String(adaptive.imageWidth));
      parsed.searchParams.set('q', String(adaptive.unsplashQuality));
      parsed.searchParams.set('auto', 'format');
      return parsed.toString();
    } catch {
      return posterOrVideoUrl;
    }
  }

  return posterOrVideoUrl;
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
  timeoutMs = 120000
): Promise<XhrUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;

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

  // Try Server-Side Proxy First if available (keeps everything on backend)
  let serverNotConfigured = false;
  try {
    const formData = new FormData();
    formData.append('file', uploadPayload);
    formData.append('resource_type', resourceType);
    formData.append('folder', folder);

    const serverRes = await postFormDataWithProgress(
      '/api/cloudinary/upload',
      formData,
      onProgress,
      timeoutMs
    );

    if (serverRes.status >= 200 && serverRes.status < 300) {
      const data = JSON.parse(serverRes.responseText || '{}');
      if (data.secure_url) {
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
      throw new Error('Invalid server response during upload');
    }

    const errMsg = parseErrorResponse(serverRes.responseText, serverRes.status);
    if (serverRes.status === 400 && errMsg.toLowerCase().includes('not configured')) {
      serverNotConfigured = true;
    } else if (serverRes.status === 404) {
      // Proxy route absent (static preview)
      serverNotConfigured = true;
    } else {
      throw new Error(errMsg);
    }
  } catch (err) {
    if (!serverNotConfigured) {
      // Only fall back to direct upload when credentials exist client-side and server wasn't reached cleanly
      if (!(cloudName && uploadPreset)) {
        throw err;
      }
    }
  }

  // 2. Direct Unsigned Upload to Cloudinary API (NO API SECRET REQUIRED)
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
    if (!data.secure_url) {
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

  // 3. Local preview mode ONLY when neither server nor client Cloudinary credentials are configured
  if (serverNotConfigured) {
    onProgress?.(100);
    const localUrl = URL.createObjectURL(uploadPayload);
    const simId = `infinity_sim_${Date.now()}`;
    return {
      publicId: simId,
      secureUrl: localUrl,
      optimizedUrl: localUrl,
      thumbnailUrl: isVideo
        ? 'https://images.unsplash.com/photo-1492691527719-9d1e07e534b4?w=700&auto=format&fit=crop&q=80'
        : localUrl,
      resourceType,
      format: isVideo ? 'mp4' : 'jpg',
      bytes: uploadPayload.size,
      width: 1080,
      height: 1920,
      duration: isVideo ? 15 : undefined,
      createdAt: new Date().toISOString(),
    };
  }

  throw new Error('Upload service is unavailable');
}
