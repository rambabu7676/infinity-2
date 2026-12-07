import React, { useId } from 'react';

interface InfinityLogoProps {
  size?: 'md' | 'sm';
}

export const InfinityLogo: React.FC<InfinityLogoProps> = ({ size = 'md' }) => {
  const rawId = useId();
  const gradientId = `infinity-header-grad-${rawId.replace(/:/g, '')}`;

  const isSmall = size === 'sm';

  return (
    <div
      className={`inline-flex items-center select-none ${
        isSmall ? 'gap-1.5' : 'gap-2'
      }`}
    >
      <svg
        viewBox="0 0 64 32"
        className={`${
          isSmall ? 'w-8 h-4' : 'w-9 h-[18px]'
        } shrink-0 drop-shadow-[0_0_6px_rgba(0,229,255,0.32)]`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        shapeRendering="geometricPrecision"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="15%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#00E5FF" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
        </defs>

        {/* Thick, smooth infinity loop */}
        <path
          d="M32 16 C37 8 43 5.5 49 5.5 C56 5.5 60 10.5 60 16 C60 21.5 56 26.5 49 26.5 C43 26.5 37 24 32 16 C27 8 21 5.5 15 5.5 C8 5.5 4 10.5 4 16 C4 21.5 8 26.5 15 26.5 C21 26.5 27 24 32 16 Z"
          stroke={`url(#${gradientId})`}
          strokeWidth="5.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <span
        className={`font-['Outfit',sans-serif] font-bold tracking-[0.5px] text-white leading-none antialiased ${
          isSmall ? 'text-[18px]' : 'text-[21px]'
        }`}
      >
        Infinity
      </span>
    </div>
  );
};
