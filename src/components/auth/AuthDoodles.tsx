import React from 'react';
import { StarDoodle, WashiTape } from '../Doodles';

export function PaperCutoutEnvelope({ className = 'w-20 h-16' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 88 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="6"
        y="10"
        width="76"
        height="46"
        rx="6"
        style={{ fill: 'var(--bg-paper-solid)', stroke: 'var(--border-strong)' }}
        strokeWidth="1.5"
      />
      <path
        d="M8 14L44 37L80 14"
        style={{ stroke: 'var(--border-strong)' }}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 52L34 32"
        style={{ stroke: 'var(--accent-sage)' }}
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M78 52L54 32"
        style={{ stroke: 'var(--accent-sage)' }}
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <circle
        cx="44"
        cy="36"
        r="6.5"
        style={{ fill: 'var(--accent-olive-soft)', stroke: 'var(--accent-sage)' }}
        strokeWidth="1.2"
      />
      <path
        d="M44 32.5L44.9 35L47.4 35.9L44.9 36.8L44 39.3L43.1 36.8L40.6 35.9L43.1 35L44 32.5Z"
        style={{ fill: 'var(--accent-sage)' }}
      />
    </svg>
  );
}

export function ScrapbookStamp({
  label = 'PRIVATE',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-sm border border-dashed border-[var(--border-strong)] bg-[var(--accent-olive-soft)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--accent-sage)] -rotate-2 ${className}`}
    >
      {label}
    </span>
  );
}

export function PaperCutoutNote({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`paper-card relative rounded-2xl p-4 ${className}`}
    >
      <WashiTape variant="cream" rotate={2.5} className="absolute -top-2 left-1/2 -translate-x-1/2" />
      <p className="font-serif text-sm italic leading-relaxed text-[var(--text-primary)]">
        “A quiet place under the stars to gather your thoughts, plan gently, and keep what matters close.”
      </p>
      <div className="mt-2.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
        <StarDoodle className="h-3 w-3" />
        <span>Starry nights · Private sanctuary</span>
      </div>
    </div>
  );
}
