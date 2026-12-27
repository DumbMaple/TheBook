import React from 'react';
import type { MiloAvatarStyle } from '../types';

export type { MiloAvatarStyle };

const STORAGE_KEY = 'the_book_milo_avatar_v1';

export function readMiloAvatar(): MiloAvatarStyle {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'girl' ? 'girl' : 'boy';
  } catch {
    return 'boy';
  }
}

export function saveMiloAvatar(style: MiloAvatarStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function MiloAvatar({
  style = 'boy',
  className = 'h-12 w-12',
}: {
  style?: MiloAvatarStyle;
  className?: string;
}) {
  if (style === 'girl') {
    return (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        className={className}
        role="img"
        aria-label="Girl companion avatar"
      >
        <defs>
          <linearGradient id="miloGirlBg" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
            <stop stopColor="#e8f1fb" />
            <stop offset="1" stopColor="#f7eef1" />
          </linearGradient>
          <clipPath id="miloGirlClip">
            <circle cx="40" cy="40" r="40" />
          </clipPath>
        </defs>
        <g clipPath="url(#miloGirlClip)">
        <circle cx="40" cy="40" r="40" fill="url(#miloGirlBg)" />
        {/* Back flowing hair */}
        <path
          d="M19 42C19 24 28 15 40 15C52 15 61 24 61 42C61 54 57 62 52 65C47 61 33 61 28 65C23 62 19 54 19 42Z"
          fill="#2d3b54"
        />
        {/* Shoulders / sweater */}
        <path
          d="M21 82C23 63 30 58 40 58C50 58 57 63 59 82"
          fill="#4a6b94"
        />
        {/* Collar */}
        <path d="M33 58C36 62 44 62 47 58" fill="#f6f9fd" />
        {/* Neck */}
        <rect x="36" y="51" width="8" height="9" rx="4" fill="#f2d2bc" />
        {/* Ears */}
        <circle cx="24" cy="40" r="3.5" fill="#efc9b0" />
        <circle cx="56" cy="40" r="3.5" fill="#efc9b0" />
        {/* Face */}
        <ellipse cx="40" cy="39" rx="15.5" ry="16.5" fill="#f7dac6" />
        {/* Rosy cheeks */}
        <ellipse cx="31" cy="43.5" rx="3" ry="1.8" fill="#eab5ad" opacity="0.7" />
        <ellipse cx="49" cy="43.5" rx="3" ry="1.8" fill="#eab5ad" opacity="0.7" />
        {/* Eyes & lashes */}
        <circle cx="33.5" cy="39" r="2.2" fill="#1f2a40" />
        <circle cx="46.5" cy="39" r="2.2" fill="#1f2a40" />
        <circle cx="34.2" cy="38.2" r="0.7" fill="#ffffff" />
        <circle cx="47.2" cy="38.2" r="0.7" fill="#ffffff" />
        <path d="M30.5 36.8C32 35.6 34.5 35.6 36 36.7" stroke="#2d3b54" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M44 36.7C45.5 35.6 48 35.6 49.5 36.8" stroke="#2d3b54" strokeWidth="1.2" strokeLinecap="round" />
        {/* Gentle smile */}
        <path d="M36.5 45.8C38.5 47.8 41.5 47.8 43.5 45.8" stroke="#9e5a55" strokeWidth="1.6" strokeLinecap="round" />
        {/* Side-parted bangs */}
        <path
          d="M23 36C23 23 31 16 40 16C50 16 57 24 57 36C53 29 47 26 40 28C33 25 27 29 23 36Z"
          fill="#2d3b54"
        />
        {/* Tiny gold hair star clip */}
        <path d="M52 24L53.2 26.8L56 28L53.2 29.2L52 32L50.8 29.2L48 28L50.8 26.8L52 24Z" fill="#d9b763" />
        </g>
      </svg>
    );
  }

  // Redesigned modern guy avatar — crisp short textured fade haircut (no bun!), clean jawline, stylish overshirt & tee
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      className={className}
      role="img"
      aria-label="Boy companion avatar"
    >
      <defs>
        <linearGradient id="miloBoyBg" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
          <stop stopColor="#dbe8f7" />
          <stop offset="1" stopColor="#cedaeb" />
        </linearGradient>
        <linearGradient id="miloBoyJacket" x1="20" y1="56" x2="60" y2="80" gradientUnits="userSpaceOnUse">
          <stop stopColor="#264063" />
          <stop offset="1" stopColor="#16273f" />
        </linearGradient>
        <clipPath id="miloBoyClip">
          <circle cx="40" cy="40" r="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#miloBoyClip)">
      <circle cx="40" cy="40" r="40" fill="url(#miloBoyBg)" />
      {/* Broad shoulders / crisp navy overshirt */}
      <path d="M16 82C18 63 27 57 40 57C53 57 62 63 64 82" fill="url(#miloBoyJacket)" />
      {/* White crewneck tee under overshirt */}
      <path d="M31 58L40 72L49 58C46 57 34 57 31 58Z" fill="#f3f6fb" />
      {/* Jacket lapels */}
      <path d="M29 58L37 74L32 82L24 62L29 58Z" fill="#1e3554" />
      <path d="M51 58L43 74L48 82L56 62L51 58Z" fill="#1e3554" />
      {/* Neck with subtle shadow */}
      <rect x="35.5" y="50" width="9" height="10" rx="4" fill="#e9c1a3" />
      <path d="M35.5 52C38 54.5 42 54.5 44.5 52V55C42 56.5 38 56.5 35.5 55V52Z" fill="#d9ab8a" />
      {/* Ears */}
      <ellipse cx="23.8" cy="41.5" rx="3.2" ry="4.4" fill="#e4b899" />
      <ellipse cx="56.2" cy="41.5" rx="3.2" ry="4.4" fill="#e4b899" />
      {/* Slightly angular masculine face */}
      <path
        d="M25 35C25 24 31 19 40 19C49 19 55 24 55 35V42.5C55 49.5 48.5 54 40 54C31.5 54 25 49.5 25 42.5V35Z"
        fill="#f2cfb3"
      />
      {/* Subtle temple hair taper / sideburns */}
      <path d="M24 34C24.2 31 25.2 28 26.5 26L27.2 39.5L24.8 39L24 34Z" fill="#2c3a4f" opacity="0.88" />
      <path d="M56 34C55.8 31 54.8 28 53.5 26L52.8 39.5L55.2 39L56 34Z" fill="#2c3a4f" opacity="0.88" />
      {/* Crisp short textured side-swept hair (flat/wide modern crop — zero bun) */}
      <path
        d="M23.5 33.5C22.8 24 27.5 18.5 34.5 17.5C39.5 16.8 46.5 17.2 51.5 20.5C55 22.8 56.8 27.5 56.5 33.5C54.6 29.2 52.2 27.2 49.2 26.8C45.8 26.4 42.2 28.4 37.8 28.2C32.5 28 29.2 26.6 26.5 29.2C25.2 30.5 24.3 31.8 23.5 33.5Z"
        fill="#1e293b"
      />
      {/* Textured hair highlight sweep */}
      <path
        d="M29 22.5C34 19.5 41.5 19.2 47.5 21.5"
        stroke="#394b66"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Defined eyebrows */}
      <path d="M29.8 34.6C31.8 33.4 34.6 33.4 36.6 34.4" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
      <path d="M43.4 34.4C45.4 33.4 48.2 33.4 50.2 34.6" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
      {/* Warm confident eyes */}
      <circle cx="33.4" cy="39.2" r="2.2" fill="#172030" />
      <circle cx="46.6" cy="39.2" r="2.2" fill="#172030" />
      <circle cx="34.1" cy="38.4" r="0.7" fill="#ffffff" />
      <circle cx="47.3" cy="38.4" r="0.7" fill="#ffffff" />
      {/* Minimal nose bridge */}
      <path d="M40 39.5V43.8C40 44.6 40.7 45 41.4 44.8" stroke="#c99574" strokeWidth="1.3" strokeLinecap="round" />
      {/* Easy relaxed smile */}
      <path d="M35.8 47.4C38.2 49.4 41.8 49.4 44.4 47.2" stroke="#8f5446" strokeWidth="1.7" strokeLinecap="round" />
      {/* Subtle gold compass sparkle */}
      <path d="M62 20L62.9 22.2L65.1 23.1L62.9 24L62 26.2L61.1 24L58.9 23.1L61.1 22.2L62 20Z" fill="#d9b763" />
      </g>
    </svg>
  );
}
