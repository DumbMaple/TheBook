import React from 'react';

/* Bespoke interlocking TB (The Book) monogram logo */
export function TBLogo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        stroke="currentColor"
        strokeWidth="1.6"
        opacity="0.32"
      />
      {/* Stylized interlocking T */}
      <path
        d="M9 12.5H24.5M16.5 12.5V29"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Intertwined B looping from the T stem */}
      <path
        d="M19.5 12.5H25.2C28 12.5 29.8 14.2 29.8 16.5C29.8 18.8 28 20.4 25.2 20.4H19.5M19.5 20.4H26C29.1 20.4 31 22.3 31 24.7C31 27.2 29.1 29 26 29H16.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Tiny corner star spark */}
      <path
        d="M32 7.5L32.6 9.4L34.5 10L32.6 10.6L32 12.5L31.4 10.6L29.5 10L31.4 9.4L32 7.5Z"
        fill="currentColor"
        opacity="0.75"
      />
    </svg>
  );
}

/* Animated hand-drawn vector doodle mascot for Milo (zero raster images) */
export function MiloDoodleMascot({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      className={`${className} animate-doodle-float`}
      aria-hidden="true"
    >
      {/* Floating tiny stars */}
      <path
        d="M16 20L17.2 23.5L20.7 24.7L17.2 25.9L16 29.4L14.8 25.9L11.3 24.7L14.8 23.5L16 20Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
      <circle cx="65" cy="18" r="1.8" fill="currentColor" opacity="0.7" />
      <path d="M62 28H68M65 25V31" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.75" />

      {/* Little cozy round spirit / owl body */}
      <path
        d="M24 31C23 24 27 19 31 23C34 21 46 21 49 23C53 19 57 24 56 31C59 37 59 50 54 58C49 64 31 64 26 58C21 50 21 37 24 31Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Cute eyes */}
      <circle cx="33.5" cy="37.5" r="2.2" fill="currentColor" />
      <circle cx="46.5" cy="37.5" r="2.2" fill="currentColor" />
      {/* Tiny beak / smile */}
      <path d="M38 41.5L40 44L42 41.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {/* Rosy doodle cheeks */}
      <path d="M27.5 42.5H30.5" stroke="#e8a598" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M49.5 42.5H52.5" stroke="#e8a598" strokeWidth="2.4" strokeLinecap="round" />
      {/* Cozy scarf line */}
      <path d="M26 50C34 53 46 53 54 50" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M46 52L49 61" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      {/* Little open doodle book held below */}
      <path
        d="M27 65C32 62.5 37 63 40 65.5C43 63 48 62.5 53 65"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function StarDoodle({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2.5C12.3 7.4 16.6 11.7 21.5 12C16.6 12.3 12.3 16.6 12 21.5C11.7 16.6 7.4 12.3 2.5 12C7.4 11.7 11.7 7.4 12 2.5Z" />
    </svg>
  );
}

export function MoonStarsDoodle({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} animate-doodle-sway`}
      aria-hidden="true"
    >
      <path d="M41 14C31 15 24 24 25 35C26 45 35 53 46 52C38 56 26 54 19 46C12 37 13 24 22 17C28 13 35 12 41 14Z" />
      <path d="M48 20L49.2 23.2L52.4 24.4L49.2 25.6L48 28.8L46.8 25.6L43.6 24.4L46.8 23.2L48 20Z" />
      <circle cx="53" cy="36" r="1.5" fill="currentColor" />
      <path d="M38 35H42M40 33V37" strokeWidth="1.4" />
    </svg>
  );
}

export function OpenBookDoodle({ className = 'w-16 h-12' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 72 52"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} animate-doodle-float`}
      aria-hidden="true"
    >
      <path d="M36 14C28 8 16 8 8 12V40C16 36 28 36 36 42C44 36 56 36 64 40V12C56 8 44 8 36 14Z" />
      <path d="M36 14V42" />
      <path d="M15 19C20 17.5 26 18 30 20" strokeWidth="1.3" opacity="0.7" />
      <path d="M15 26C20 24.5 26 25 30 27" strokeWidth="1.3" opacity="0.7" />
      <path d="M42 20C46 18 52 17.5 57 19" strokeWidth="1.3" opacity="0.7" />
      <path d="M42 27C46 25 52 24.5 57 26" strokeWidth="1.3" opacity="0.7" />
      <path d="M51 32L52.5 34.5L55 36L52.5 37.5L51 40L49.5 37.5L47 36L49.5 34.5L51 32Z" strokeWidth="1.1" />
    </svg>
  );
}

export function LeafSprigDoodle({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 40C16 32 26 20 39 9" />
      <path d="M19 28C15 24 14 18 19 15C22 18 22 23 19 28Z" />
      <path d="M25 22C30 22 35 20 36 15C31 14 27 17 25 22Z" />
      <path d="M14 34C10 34 7 31 7 27C11 27 14 30 14 34Z" />
      <path d="M31 16C28 12 29 8 33 6C35 9 34 13 31 16Z" />
    </svg>
  );
}

export function PaperPlaneDoodle({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} animate-doodle-float`}
      aria-hidden="true"
    >
      <path d="M31 6L4 17L15 21L21 31L31 6Z" />
      <path d="M31 6L15 21" />
    </svg>
  );
}

export function WavyUnderline({ className = 'w-28 h-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2 7C18 3 34 10 52 6C70 2 88 10 118 5" />
    </svg>
  );
}

export function CurvedArrowDoodle({ className = 'w-8 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 42 26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 19C12 6 25 5 37 12" />
      <path d="M32 6L38 12.5L29.5 14.5" />
    </svg>
  );
}

export function CloudDoodle({ className = 'w-9 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 17H27C30.3 17 33 14.6 33 11.7C33 9 30.8 6.8 28 6.5C27.2 3.8 24.4 2 21 2C17.5 2 14.6 4.1 13.9 7.1C13.4 7 12.9 6.9 12.3 6.9C8.8 6.9 6 9.3 6 12.2C6 14.9 7.2 17 9 17Z" />
    </svg>
  );
}

export function HeartDoodle({
  className = 'w-5 h-5',
  filled = false,
}: {
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 20C12 20 4.5 14.8 4.5 9.2C4.5 6.4 6.7 4.5 9.2 4.5C10.8 4.5 12 5.4 12 6.8C12 5.4 13.4 4.5 14.9 4.5C17.3 4.5 19.5 6.4 19.5 9.2C19.5 14.8 12 20 12 20Z" />
    </svg>
  );
}

export function WashiTape({
  className = '',
  variant = 'cream',
  rotate = -2,
}: {
  className?: string;
  variant?: 'cream' | 'sage' | 'blush';
  rotate?: number;
}) {
  const bg =
    variant === 'blush'
      ? 'bg-[#e6d5b4]/45 dark:bg-[#d6b6ae]/20'
      : 'bg-[#dbe7f6]/65 dark:bg-[#ffffff]/14';
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none block h-4 w-16 rounded-[1px] border-x border-dashed border-[var(--border-strong)] ${bg} ${className}`}
      style={{ transform: `rotate(${rotate}deg)` }}
    />
  );
}
