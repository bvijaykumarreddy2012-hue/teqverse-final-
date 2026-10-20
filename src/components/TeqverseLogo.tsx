import React, { useState, useEffect } from 'react';
import { useTheme } from '../context/ThemeContext';

interface TeqverseLogoProps {
  variant?: 'white' | 'blue' | 'normal' | 'auto';
  showTagline?: boolean;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  customLogoUrl?: string;
}

export const TeqverseLogo: React.FC<TeqverseLogoProps> = ({
  variant = 'auto',
  showTagline = true,
  className = '',
  size = 'md',
  customLogoUrl
}) => {
  const { theme } = useTheme();
  const [useFallbackSvg, setUseFallbackSvg] = useState(false);

  // Determine dark vs light rendition
  const isWhite =
    variant === 'white'
      ? true
      : variant === 'normal' || variant === 'blue'
      ? false
      : theme === 'dark';

  const logoSrc = customLogoUrl && customLogoUrl.trim() ? customLogoUrl : (isWhite ? '/logo-white.png' : '/logo.png');

  // When theme or variant switches, reset fallback state
  useEffect(() => {
    setUseFallbackSvg(false);
  }, [logoSrc]);

  // Responsive height scaling
  const heightClasses = {
    xs: 'h-6 sm:h-7',
    sm: 'h-7 sm:h-8',
    md: 'h-10 sm:h-11',
    lg: 'h-13 sm:h-14',
    xl: 'h-16 sm:h-20',
    '2xl': 'h-24 sm:h-28'
  };

  // 1. Primary: Official transparent image asset
  if (!useFallbackSvg) {
    return (
      <div className={`inline-flex items-center justify-center select-none bg-transparent ${className}`}>
        <img
          src={logoSrc}
          alt={isWhite ? 'TEQVERSE White Logo' : 'TEQVERSE Logo'}
          className={`${heightClasses[size]} w-auto max-w-full object-contain transition-all duration-200 hover:scale-[1.02] bg-transparent ${
            isWhite ? 'filter drop-shadow-sm' : 'filter drop-shadow-xs'
          }`}
          onError={() => setUseFallbackSvg(true)}
          loading="eager"
        />
      </div>
    );
  }

  // 2. High-precision vector fallback in case image asset cannot be loaded
  const textFill = isWhite ? '#FFFFFF' : '#0B4DB7';
  const taglineFill = isWhite ? '#00E5FF' : '#0284C7';
  const streakId = `teqverse-streak-${isWhite ? 'dark' : 'light'}`;
  const starId = `teqverse-star-${isWhite ? 'dark' : 'light'}`;
  const glowId = `teqverse-glow-${isWhite ? 'dark' : 'light'}`;
  const viewBox = showTagline ? '0 0 740 215' : '0 0 740 155';

  return (
    <div className={`inline-flex flex-col items-start justify-center select-none bg-transparent ${className}`}>
      <svg
        viewBox={viewBox}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${heightClasses[size]} w-auto object-contain transition-all duration-200 hover:scale-[1.02]`}
        role="img"
        aria-label="TEQVERSE - Technology Beyond Boundaries"
      >
        <defs>
          <linearGradient id={streakId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#EA580C" />
            <stop offset="30%" stopColor="#F97316" />
            <stop offset="65%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#FBBF24" />
          </linearGradient>

          <linearGradient id={starId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="25%" stopColor="#FEF08A" />
            <stop offset="60%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>

          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        <g>
          {/* T */}
          <path d="M 20 40 L 96 40 L 96 66 L 70 66 L 70 148 L 46 148 L 46 66 L 20 66 Z" fill={textFill} />
          {/* E */}
          <path d="M 112 40 L 176 40 L 176 66 L 138 66 L 138 82 L 170 82 L 170 106 L 138 106 L 138 122 L 178 122 L 178 148 L 112 148 Z" fill={textFill} />
          {/* Q */}
          <path d="M 235 40 C 202 40 182 62 182 94 C 182 126 202 148 235 148 C 248 148 260 144 270 136 L 284 150 L 298 136 L 283 121 C 287 113 289 104 289 94 C 289 62 268 40 235 40 Z M 235 66 C 252 66 263 78 263 94 C 263 110 252 122 235 122 C 218 122 208 110 208 94 C 208 78 218 66 235 66 Z" fill={textFill} />
          {/* V */}
          <path d="M 302 40 L 328 40 L 354 116 L 380 40 L 406 40 L 368 148 L 340 148 Z" fill={textFill} />
          {/* E */}
          <path d="M 420 40 L 484 40 L 484 66 L 446 66 L 446 82 L 478 82 L 478 106 L 446 106 L 446 122 L 486 122 L 486 148 L 420 148 Z" fill={textFill} />
          {/* R */}
          <path d="M 502 40 L 552 40 C 572 40 584 50 584 68 C 584 81 575 91 561 94 L 588 148 L 560 148 L 536 98 L 528 98 L 528 148 L 502 148 Z M 528 64 L 548 64 C 555 64 560 69 560 76 C 560 83 555 88 548 88 L 528 88 Z" fill={textFill} />
          {/* S */}
          <path d="M 648 60 C 642 48 630 40 614 40 C 596 40 584 50 584 65 C 584 79 595 86 612 90 L 626 93 C 642 97 652 105 652 120 C 652 138 636 150 614 150 C 592 150 578 139 572 124 L 594 116 C 598 125 605 131 614 131 C 623 131 630 126 630 119 C 630 112 622 107 608 104 L 594 101 C 576 96 564 87 564 68 C 564 51 582 38 608 38 C 628 38 643 48 650 62 Z" fill={textFill} />
          {/* E */}
          <path d="M 664 40 L 728 40 L 728 66 L 690 66 L 690 82 L 722 82 L 722 106 L 690 106 L 690 122 L 730 122 L 730 148 L 664 148 Z" fill={textFill} />
        </g>

        {/* Dynamic orange checkmark streak */}
        <path
          d="M 230 120 C 235 110 248 95 264 80 C 278 66 298 50 316 38 C 322 34 329 39 326 46 C 314 74 290 114 270 142 C 265 149 257 150 252 144 L 232 118 C 228 113 234 107 239 112 L 253 128 C 267 106 288 72 308 48 C 300 55 284 69 270 82 C 254 98 242 112 230 120 Z"
          fill={`url(#${streakId})`}
          filter={`url(#${glowId})`}
        />

        {/* 4-point star sparkle */}
        <g transform="translate(340, 26)">
          <circle cx="0" cy="0" r="16" fill="#FBBF24" opacity={isWhite ? '0.35' : '0.2'} />
          <path d="M 0 -22 C 1 -7 7 -1 22 0 C 7 1 1 7 0 22 C -1 7 -7 1 -22 0 C -7 -1 -1 -7 0 -22 Z" fill={`url(#${starId})`} />
          <circle cx="0" cy="0" r="3.5" fill="#FFFFFF" />
        </g>

        {showTagline && (
          <text
            x="368"
            y="198"
            textAnchor="middle"
            fill={taglineFill}
            fontFamily="'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif"
            fontSize="26"
            fontWeight="700"
            letterSpacing="0.04em"
          >
            Technology Beyond Boundaries
          </text>
        )}
      </svg>
    </div>
  );
};
