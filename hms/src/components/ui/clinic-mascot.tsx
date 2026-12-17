'use client';

import { cn } from '@/lib/utils';

export type MascotMood = 'wave' | 'calm' | 'search' | 'celebrate';

interface ClinicMascotProps {
  mood?: MascotMood;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-16 w-16',
  md: 'h-24 w-24',
  lg: 'h-32 w-32',
};

/**
 * Custom animated Doctor character SVG with breathing float, eye blink,
 * waving hand, and stethoscope pulse—designed for Apple-minimal surfaces.
 */
export function ClinicMascot({ mood = 'calm', size = 'md', className }: ClinicMascotProps) {
  return (
    <div
      className={cn(
        'relative inline-flex select-none items-center justify-center',
        SIZE_MAP[size],
        className
      )}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full animate-mascot-float"
      >
        {/* Soft ambient sky-tint halo */}
        <circle cx="60" cy="62" r="48" fill="var(--color-sky-tint)" />
        <circle
          cx="60"
          cy="62"
          r="48"
          stroke="var(--color-notion-blue)"
          strokeOpacity="0.16"
          strokeWidth="1.5"
        />

        {/* Celebrate sparkles */}
        {mood === 'celebrate' && (
          <g className="animate-pulse-soft">
            <circle cx="22" cy="30" r="3" fill="var(--color-marigold)" />
            <circle cx="98" cy="28" r="3.5" fill="var(--color-notion-blue)" />
            <circle cx="102" cy="54" r="2.5" fill="#10b981" />
          </g>
        )}

        {/* Doctor Shoulders & White Coat */}
        <path
          d="M28 104 C28 84, 40 76, 60 76 C80 76, 92 84, 92 104"
          fill="var(--color-pure-white)"
          stroke="var(--color-charcoal)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Inner Blue Scrubs V-Neck */}
        <path d="M49 77 L60 95 L71 77 Z" fill="var(--color-notion-blue)" />

        {/* Stethoscope */}
        <path
          d="M44 78 C42 90, 48 96, 60 96 C72 96, 78 90, 76 78"
          stroke="var(--color-charcoal)"
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
        <circle
          cx="60"
          cy="97"
          r="4.5"
          fill="var(--color-marigold)"
          stroke="var(--color-charcoal)"
          strokeWidth="2"
          className="animate-pulse-soft"
        />

        {/* Neck */}
        <rect x="53" y="67" width="14" height="12" rx="6" fill="#f3c6a5" />

        {/* Ears */}
        <circle cx="37" cy="50" r="4.5" fill="#f3c6a5" stroke="var(--color-charcoal)" strokeWidth="2" />
        <circle cx="83" cy="50" r="4.5" fill="#f3c6a5" stroke="var(--color-charcoal)" strokeWidth="2" />

        {/* Head */}
        <rect
          x="39"
          y="26"
          width="42"
          height="46"
          rx="20"
          fill="#f7d3b8"
          stroke="var(--color-charcoal)"
          strokeWidth="2.5"
        />

        {/* Hair */}
        <path
          d="M39 42 C39 27, 49 21, 61 21 C74 21, 81 28, 81 41 C76 34, 68 32, 59 32 C50 32, 43 35, 39 42 Z"
          fill="#1f2937"
        />

        {/* Eyes */}
        {mood === 'celebrate' ? (
          <>
            <path
              d="M47 49 C49 45, 53 45, 55 49"
              stroke="var(--color-charcoal)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M65 49 C67 45, 71 45, 73 49"
              stroke="var(--color-charcoal)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <ellipse
              cx="51"
              cy="48"
              rx="2.6"
              ry="3.4"
              fill="var(--color-charcoal)"
              className="animate-mascot-blink"
            />
            <ellipse
              cx="69"
              cy="48"
              rx="2.6"
              ry="3.4"
              fill="var(--color-charcoal)"
              className="animate-mascot-blink"
            />
          </>
        )}

        {/* Warm Smile */}
        {mood === 'search' ? (
          <circle cx="60" cy="59" r="2.2" fill="var(--color-charcoal)" />
        ) : (
          <path
            d="M53 58 C56 62, 64 62, 67 58"
            stroke="var(--color-charcoal)"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        )}

        {/* Subtle Cheek Blush */}
        <circle cx="46" cy="55" r="2.8" fill="#f64932" fillOpacity="0.18" />
        <circle cx="74" cy="55" r="2.8" fill="#f64932" fillOpacity="0.18" />

        {/* Waving Hand */}
        {(mood === 'wave' || mood === 'celebrate') && (
          <g className="animate-mascot-wave">
            <rect
              x="91"
              y="62"
              width="12"
              height="16"
              rx="6"
              fill="#f7d3b8"
              stroke="var(--color-charcoal)"
              strokeWidth="2.2"
            />
          </g>
        )}

        {/* Search Magnifier */}
        {mood === 'search' && (
          <g>
            <circle
              cx="94"
              cy="82"
              r="8.5"
              fill="var(--color-pure-white)"
              stroke="var(--color-notion-blue)"
              strokeWidth="2.5"
            />
            <line
              x1="100"
              y1="88"
              x2="107"
              y2="95"
              stroke="var(--color-notion-blue)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
