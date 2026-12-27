import React from 'react';

const LIGHT_SKY_BG_URL = '/assets/aistudio/image_7e9ed7df.png';
const DARK_STARRY_BG_URL = '/assets/aistudio/image_d9a73f8f.png';

const TWINKLE_STARS = [
  { top: '12%', left: '16%', size: 2.5, delay: '0s', duration: '4.2s' },
  { top: '24%', left: '78%', size: 3, delay: '1.1s', duration: '3.9s' },
  { top: '42%', left: '44%', size: 2, delay: '1.9s', duration: '4.8s' },
  { top: '58%', left: '88%', size: 2.5, delay: '0.6s', duration: '4.4s' },
  { top: '72%', left: '14%', size: 2.5, delay: '2.3s', duration: '5.1s' },
  { top: '82%', left: '65%', size: 3, delay: '1.4s', duration: '4.0s' },
];

export function StarryBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ contain: 'strict' }}
    >
      {/* Drifting painted sky layers (slightly overscanned to crop corner watermark & enable smooth motion) */}
      <div className="absolute -inset-16">
        <div
          className="absolute inset-0 animate-starry-drift bg-cover bg-center opacity-100 dark:opacity-0 transition-opacity duration-500 scale-[1.06]"
          style={{ backgroundImage: `url(${LIGHT_SKY_BG_URL})` }}
        />
        <div
          className="absolute inset-0 animate-starry-drift bg-cover bg-center opacity-0 dark:opacity-100 transition-opacity duration-500"
          style={{ backgroundImage: `url(${DARK_STARRY_BG_URL})` }}
        />
      </div>

      {/* Soft frost veil in light mode (keeps blue & gold clouds softly muted, not overpowering); starry veil in dark mode */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#f6f9fd]/72 via-[#f1f5fb]/58 to-[#f6f9fd]/82 dark:from-[#05070b]/54 dark:via-[#05070b]/54 dark:to-[#05070b]/54 transition-colors duration-300" />

      {/* Subtle twinkling specks */}
      {TWINKLE_STARS.map((s, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-[#c9a85c] dark:bg-[#f5e3a6] animate-twinkle opacity-45 dark:opacity-85"
          style={{
            top: s.top,
            left: s.left,
            width: `${s.size}px`,
            height: `${s.size}px`,
            animationDelay: s.delay,
            animationDuration: s.duration,
          }}
        />
      ))}
    </div>
  );
}
