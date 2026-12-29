import { useEffect, useState } from 'react';
import {
  ImageSizePreset,
  NetworkSpeedTier,
  getAdaptiveVideoUrl,
  getDeviceCapabilityProfile,
  getNetworkSpeedTier,
  getResponsiveImageProps,
} from './cloudinary';

const preloadedImageKeys = new Set<string>();
const MAX_PRELOADED_IMAGES = 120;

let sharedPreloadVideoEl: HTMLVideoElement | null = null;
let lastPreloadedVideoUrl = '';

export function isDocumentVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState === 'visible';
}

export function usePageVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() => isDocumentVisible());

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  return visible;
}

export function isLowEndPerformanceMode(): boolean {
  if (typeof window === 'undefined') return false;
  const device = getDeviceCapabilityProfile();
  let reducedMotion = false;
  try {
    reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    reducedMotion = false;
  }
  return device.isLowEndDevice || reducedMotion;
}

/**
 * Marks low-end / reduced-motion devices on <html> so CSS can safely disable
 * expensive per-tile backdrop blurs during scrolling while keeping full glass effects on capable phones.
 */
export function applyPerformanceClassToRoot(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (isLowEndPerformanceMode()) {
    root.classList.add('perf-low-end');
  } else {
    root.classList.remove('perf-low-end');
  }
}

/**
 * Schedules non-urgent work during browser idle time with a safe timeout fallback.
 */
export function scheduleIdleTask(fn: () => void, timeoutMs = 450): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(fn, { timeout: timeoutMs });
    return () => win.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(fn, 180);
  return () => window.clearTimeout(timer);
}

/**
 * Warms browser cache for a single image using canonical CDN-friendly URLs.
 * Skips when the tab is hidden or already warmed.
 */
export function preloadImageUrl(
  rawUrl: string | undefined,
  preset: ImageSizePreset = 'full',
  networkTier?: NetworkSpeedTier
): void {
  if (!rawUrl || typeof window === 'undefined' || !isDocumentVisible()) return;
  const tier = networkTier || getNetworkSpeedTier();
  const { src } = getResponsiveImageProps(rawUrl, { preset, networkTier: tier });
  if (!src || src.startsWith('blob:') || src.startsWith('data:')) return;
  if (preloadedImageKeys.has(src)) return;

  if (preloadedImageKeys.size >= MAX_PRELOADED_IMAGES) {
    const oldest = preloadedImageKeys.values().next().value;
    if (oldest) preloadedImageKeys.delete(oldest);
  }
  preloadedImageKeys.add(src);

  const img = new Image();
  img.decoding = 'async';
  img.src = src;
}

/**
 * Smartly preloads ONLY metadata / initial bytes for the next video using a single
 * recycled off-DOM <video preload="metadata"> element.
 * Automatically skipped on slow connections, saveData, low-end devices, or hidden tabs.
 */
export function preloadNextVideoUrl(
  rawVideoUrl: string | undefined,
  networkTier?: NetworkSpeedTier
): void {
  if (!rawVideoUrl || typeof document === 'undefined' || !isDocumentVisible()) return;
  const tier = networkTier || getNetworkSpeedTier();
  const device = getDeviceCapabilityProfile();

  // Protect data & CPU on slow networks and low-end phones (posters still preload!)
  if (tier === 'slow' || device.isLowEndDevice || device.prefersReducedData) {
    cancelVideoPreload();
    return;
  }

  const adaptiveUrl = getAdaptiveVideoUrl(rawVideoUrl, tier);
  if (!adaptiveUrl || adaptiveUrl.startsWith('blob:') || adaptiveUrl.startsWith('data:')) return;
  if (adaptiveUrl === lastPreloadedVideoUrl) return;

  if (!sharedPreloadVideoEl) {
    sharedPreloadVideoEl = document.createElement('video');
    sharedPreloadVideoEl.muted = true;
    sharedPreloadVideoEl.playsInline = true;
    sharedPreloadVideoEl.preload = 'metadata';
  }

  lastPreloadedVideoUrl = adaptiveUrl;
  sharedPreloadVideoEl.src = adaptiveUrl;
  try {
    sharedPreloadVideoEl.load();
  } catch {
    // ignore browser preload restrictions
  }
}

export function cancelVideoPreload(): void {
  lastPreloadedVideoUrl = '';
  if (!sharedPreloadVideoEl) return;
  try {
    sharedPreloadVideoEl.removeAttribute('src');
    sharedPreloadVideoEl.load();
  } catch {
    // ignore
  }
}
