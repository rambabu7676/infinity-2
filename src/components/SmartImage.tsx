import React, { useMemo, useState } from 'react';
import {
  ImageSizePreset,
  NetworkSpeedTier,
  getResponsiveImageProps,
} from '../utils/cloudinary';

export interface SmartImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes'> {
  src?: string;
  preset?: ImageSizePreset;
  sizes?: string;
  networkTier?: NetworkSpeedTier;
  priority?: boolean;
}

/**
 * Responsive, CDN-cached, lazy-loading image component.
 * Uses Cloudinary/Unsplash f_auto, q_auto, canonical widths & srcset/sizes without altering layout.
 */
export const SmartImage: React.FC<SmartImageProps> = ({
  src = '',
  preset = 'grid',
  sizes,
  networkTier,
  priority = false,
  loading,
  decoding,
  fetchPriority,
  onError,
  ...rest
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const useOriginalFallback = Boolean(src) && failedSrc === src;

  const responsive = useMemo(() => {
    if (!src || useOriginalFallback) {
      return { src };
    }
    return getResponsiveImageProps(src, { preset, sizes, networkTier });
  }, [src, useOriginalFallback, preset, sizes, networkTier]);

  const handleError: React.ReactEventHandler<HTMLImageElement> = (e) => {
    // If an optimized transform fails once on a legacy asset, retry original URL safely
    if (!useOriginalFallback && src && responsive.src !== src) {
      setFailedSrc(src);
      return;
    }
    onError?.(e);
  };

  return (
    <img
      src={responsive.src}
      srcSet={useOriginalFallback ? undefined : responsive.srcSet}
      sizes={useOriginalFallback ? undefined : responsive.sizes}
      loading={loading ?? (priority ? 'eager' : 'lazy')}
      decoding={decoding ?? 'async'}
      fetchPriority={fetchPriority ?? (priority ? 'high' : undefined)}
      onError={handleError}
      {...rest}
    />
  );
};
