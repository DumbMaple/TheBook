import React from 'react';
import { Clock } from 'lucide-react';
import type { IntegrationProvider } from '../types';

export function SpotifyIcon({
  className = 'h-6 w-6',
  monochrome = false,
}: {
  className?: string;
  monochrome?: boolean;
}) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Spotify">
      <circle
        cx="12"
        cy="12"
        r="12"
        fill={monochrome ? 'var(--accent-olive)' : '#1DB954'}
      />
      <path
        d="M17.3 10.6c-3.3-2-8.7-2.2-11.8-1.2-.5.2-1-.1-1.2-.6-.2-.5.1-1 .6-1.2 3.6-1.1 9.6-.9 13.4 1.4.5.3.6.9.3 1.4-.3.4-.9.5-1.3.2zm-.2 3c-.2.4-.7.5-1.1.3-2.7-1.7-6.9-2.2-10.1-1.2-.4.1-.9-.1-1-.5-.1-.4.1-.9.5-1 3.7-1.1 8.3-.6 11.4 1.3.4.3.5.7.3 1.1zm-1.2 2.9c-.2.3-.6.4-.9.2-2.4-1.5-5.4-1.8-8.9-1-.3.1-.7-.1-.8-.5-.1-.3.1-.7.5-.8 3.9-.9 7.2-.5 9.9 1.1.3.2.4.6.2 1z"
        fill={monochrome ? 'var(--bg-paper-solid)' : '#0b0f14'}
      />
    </svg>
  );
}

export function StravaIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Strava">
      <rect width="24" height="24" rx="6" fill="#FC4C02" />
      <path d="M10.8 4.6L6.6 13h2.5l1.7-3.4L12.5 13H15L10.8 4.6z" fill="#ffffff" />
      <path d="M15 13l-1.3 2.6L12.4 13h-1.9l3.2 6.4L16.9 13H15z" fill="#ffd1bd" />
    </svg>
  );
}

export function ScreenTimeIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg bg-[#5856D6] text-white ${className}`}
      role="img"
      aria-label="Screen Time"
    >
      <Clock className="h-[58%] w-[58%]" strokeWidth={2.2} />
    </span>
  );
}

export function IntegrationBrandIcon({
  provider,
  className = 'h-6 w-6',
}: {
  provider: IntegrationProvider;
  className?: string;
}) {
  if (provider === 'spotify') return <SpotifyIcon className={className} />;
  if (provider === 'strava') return <StravaIcon className={className} />;
  return <ScreenTimeIcon className={className} />;
}
