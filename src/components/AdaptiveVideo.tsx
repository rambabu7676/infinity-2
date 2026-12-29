import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  NetworkSpeedTier,
  getAdaptiveQualityConfig,
  getAdaptiveThumbnailUrl,
  getAdaptiveVideoUrl,
  getCloudinaryAbrHlsUrl,
  getCloudinaryBaseVideoKey,
  getNetworkSpeedTier,
  reportPlaybackStall,
  subscribeToNetworkSpeedChange,
} from '../utils/cloudinary';

// Session caches so we never waste bandwidth retrying unavailable Cloudinary HLS manifests
const hlsUnavailableVideoKeys = new Set<string>();
const hlsHostFailureCounts = new Map<string, number>();
const hlsDisabledHosts = new Set<string>();
const MAX_HOST_HLS_FAILURES = 2;

function getHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function recordHlsFailure(videoKey: string, hlsUrl: string): void {
  hlsUnavailableVideoKeys.add(videoKey);
  const host = getHostname(hlsUrl);
  if (!host) return;
  const nextCount = (hlsHostFailureCounts.get(host) || 0) + 1;
  hlsHostFailureCounts.set(host, nextCount);
  if (nextCount >= MAX_HOST_HLS_FAILURES) {
    hlsDisabledHosts.add(host);
  }
}

function canAttemptHls(videoKey: string, hlsUrl: string | null): hlsUrl is string {
  if (!hlsUrl) return false;
  if (hlsUnavailableVideoKeys.has(videoKey)) return false;
  const host = getHostname(hlsUrl);
  if (host && hlsDisabledHosts.has(host)) return false;
  return true;
}

export interface AdaptiveVideoProps
  extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src' | 'poster'> {
  src?: string;
  poster?: string;
  disableAbr?: boolean;
}

export const AdaptiveVideo = React.forwardRef<HTMLVideoElement, AdaptiveVideoProps>(
  (
    {
      src = '',
      poster,
      disableAbr = false,
      autoPlay,
      preload,
      onWaiting,
      onError,
      ...rest
    },
    forwardedRef
  ) => {
    const internalVideoRef = useRef<HTMLVideoElement | null>(null);
    const hlsRef = useRef<Hls | null>(null);
    const prevProgressiveUrlRef = useRef<string>('');
    const [networkTier, setNetworkTier] = useState<NetworkSpeedTier>(() =>
      getNetworkSpeedTier()
    );
    const [hlsFailedKey, setHlsFailedKey] = useState<string | null>(null);

    useImperativeHandle(forwardedRef, () => internalVideoRef.current as HTMLVideoElement, []);

    useEffect(() => {
      return subscribeToNetworkSpeedChange(setNetworkTier);
    }, []);

    const isCloudinaryVideo = useMemo(
      () =>
        Boolean(
          src &&
            src.includes('res.cloudinary.com') &&
            src.includes('/video/upload/')
        ),
      [src]
    );

    const videoKey = useMemo(
      () => (isCloudinaryVideo ? getCloudinaryBaseVideoKey(src) : src),
      [isCloudinaryVideo, src]
    );

    const adaptiveConfig = useMemo(
      () => getAdaptiveQualityConfig(networkTier),
      [networkTier]
    );

    const hlsUrl = useMemo(() => {
      if (disableAbr || !isCloudinaryVideo) return null;
      return getCloudinaryAbrHlsUrl(src);
    }, [disableAbr, isCloudinaryVideo, src]);

    const progressiveUrl = useMemo(() => {
      if (!src) return '';
      if (!isCloudinaryVideo) return src;
      return getAdaptiveVideoUrl(src, networkTier);
    }, [isCloudinaryVideo, src, networkTier]);

    const adaptivePoster = useMemo(() => {
      if (poster) {
        return getAdaptiveThumbnailUrl(poster, networkTier);
      }
      if (isCloudinaryVideo) {
        return getAdaptiveThumbnailUrl(src, networkTier);
      }
      return undefined;
    }, [poster, isCloudinaryVideo, src, networkTier]);

    const shouldTryHls =
      !disableAbr &&
      isCloudinaryVideo &&
      hlsFailedKey !== videoKey &&
      canAttemptHls(videoKey, hlsUrl);

    // Sync HLS.js level capping dynamically when network/device tier changes
    useEffect(() => {
      const hls = hlsRef.current;
      if (!hls || !hls.levels || hls.levels.length === 0) return;

      let capIndex = -1;
      for (let i = 0; i < hls.levels.length; i++) {
        const lvl = hls.levels[i];
        const height = lvl.height || 0;
        if (height > 0 && height <= adaptiveConfig.hlsMaxHeight) {
          capIndex = i;
        }
      }
      if (capIndex === -1 && networkTier === 'slow') {
        capIndex = 0;
      }
      hls.autoLevelCapping = capIndex;
      hls.config.maxBufferLength = adaptiveConfig.hlsMaxBufferLength;
      hls.config.maxMaxBufferLength = adaptiveConfig.hlsMaxMaxBufferLength;
    }, [
      adaptiveConfig.hlsMaxHeight,
      adaptiveConfig.hlsMaxBufferLength,
      adaptiveConfig.hlsMaxMaxBufferLength,
      networkTier,
    ]);

    // Primary playback lifecycle: try Cloudinary ABR HLS (sp_auto), seamlessly fall back to q_auto MP4
    useEffect(() => {
      const videoEl = internalVideoRef.current;
      if (!videoEl || !src) return;

      const destroyHls = () => {
        if (hlsRef.current) {
          try {
            hlsRef.current.destroy();
          } catch {
            // ignore
          }
          hlsRef.current = null;
        }
      };

      const applyProgressiveSource = (preservePosition: boolean) => {
        if (!progressiveUrl) return;
        const alreadyLoaded = videoEl.getAttribute('src') === progressiveUrl;
        if (alreadyLoaded) return;

        const savedTime = preservePosition ? videoEl.currentTime : 0;
        const wasPlaying = preservePosition ? !videoEl.paused && !videoEl.ended : Boolean(autoPlay);

        videoEl.src = progressiveUrl;
        prevProgressiveUrlRef.current = progressiveUrl;

        const restoreAndPlay = () => {
          if (preservePosition && savedTime > 0.25 && Number.isFinite(savedTime)) {
            try {
              videoEl.currentTime = savedTime;
            } catch {
              // ignore seek before ready
            }
          }
          if (wasPlaying) {
            videoEl.play().catch(() => {});
          }
        };

        if (preservePosition && savedTime > 0.25) {
          const onLoaded = () => {
            videoEl.removeEventListener('loadedmetadata', onLoaded);
            restoreAndPlay();
          };
          videoEl.addEventListener('loadedmetadata', onLoaded);
        } else if (wasPlaying) {
          videoEl.play().catch(() => {});
        }
      };

      if (shouldTryHls && hlsUrl) {
        if (Hls.isSupported()) {
          destroyHls();
          const hls = new Hls({
            enableWorker: true,
            capLevelToPlayerSize: true,
            autoStartLoad: true,
            startLevel: adaptiveConfig.hlsStartLevel,
            maxBufferLength: adaptiveConfig.hlsMaxBufferLength,
            maxMaxBufferLength: adaptiveConfig.hlsMaxMaxBufferLength,
            maxBufferSize: networkTier === 'slow' ? 12 * 1000 * 1000 : 30 * 1000 * 1000,
            abrEwmaDefaultEstimate: adaptiveConfig.hlsEwmaDefaultEstimate,
            manifestLoadingTimeOut: 4500,
            manifestLoadingMaxRetry: 0,
            levelLoadingMaxRetry: 1,
            fragLoadingMaxRetry: 2,
          });
          hlsRef.current = hls;

          let fellBack = false;
          const fallbackToProgressive = () => {
            if (fellBack) return;
            fellBack = true;
            recordHlsFailure(videoKey, hlsUrl);
            destroyHls();
            setHlsFailedKey(videoKey);
            applyProgressiveSource(false);
          };

          hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
            // Apply initial max resolution cap for Smart Data Saver
            if (data.levels && data.levels.length > 0) {
              let capIndex = -1;
              for (let i = 0; i < data.levels.length; i++) {
                const height = data.levels[i].height || 0;
                if (height > 0 && height <= adaptiveConfig.hlsMaxHeight) {
                  capIndex = i;
                }
              }
              if (capIndex === -1 && networkTier === 'slow') {
                capIndex = 0;
              }
              hls.autoLevelCapping = capIndex;
            }
            if (autoPlay) {
              videoEl.play().catch(() => {});
            }
          });

          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (!data.fatal) return;
            fallbackToProgressive();
          });

          hls.loadSource(hlsUrl);
          hls.attachMedia(videoEl);

          return () => {
            destroyHls();
          };
        }

        // Native HLS support (Safari / iOS)
        if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
          destroyHls();
          if (videoEl.getAttribute('src') !== hlsUrl) {
            videoEl.src = hlsUrl;
            if (autoPlay) {
              videoEl.play().catch(() => {});
            }
          }
          return;
        }
      }

      // Progressive adaptive MP4 path (f_auto, q_auto:low|eco|auto, w_..., br_...)
      destroyHls();
      const isSameAssetTierSwitch =
        Boolean(prevProgressiveUrlRef.current) &&
        getCloudinaryBaseVideoKey(prevProgressiveUrlRef.current) === videoKey &&
        prevProgressiveUrlRef.current !== progressiveUrl;

      applyProgressiveSource(isSameAssetTierSwitch);
    }, [src, videoKey, hlsUrl, shouldTryHls, progressiveUrl, autoPlay]);

    // Cleanup HLS instance on unmount
    useEffect(() => {
      return () => {
        if (hlsRef.current) {
          try {
            hlsRef.current.destroy();
          } catch {
            // ignore
          }
          hlsRef.current = null;
        }
      };
    }, []);

    const handleWaiting: React.ReactEventHandler<HTMLVideoElement> = (e) => {
      const el = e.currentTarget;
      // Only adapt downward on real playback stalls (not seeks or paused states)
      if (!el.paused && !el.seeking && el.readyState < 3 && isCloudinaryVideo) {
        reportPlaybackStall();
      }
      onWaiting?.(e);
    };

    const handleError: React.ReactEventHandler<HTMLVideoElement> = (e) => {
      // If native Safari HLS fails on an asset without streaming profile, seamlessly fall back to MP4
      if (shouldTryHls && hlsUrl && !Hls.isSupported()) {
        recordHlsFailure(videoKey, hlsUrl);
        setHlsFailedKey(videoKey);
        const el = e.currentTarget;
        if (progressiveUrl && el.getAttribute('src') !== progressiveUrl) {
          el.src = progressiveUrl;
          if (autoPlay) {
            el.play().catch(() => {});
          }
          return;
        }
      }
      onError?.(e);
    };

    return (
      <video
        ref={internalVideoRef}
        poster={adaptivePoster}
        preload={preload ?? adaptiveConfig.preload}
        autoPlay={autoPlay}
        onWaiting={handleWaiting}
        onError={handleError}
        {...rest}
      />
    );
  }
);

AdaptiveVideo.displayName = 'AdaptiveVideo';
