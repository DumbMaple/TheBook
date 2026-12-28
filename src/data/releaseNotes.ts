export interface AuthorNote {
  id: string; // e.g., '2026-12-29-smoother-update'
  date: string; // e.g., 'Dec 29, 2026'
  version?: string; // optional e.g., 'v1.5'
  title: string; // short, subtle headline (no spoilers)
  summary: string; // 1-line friendly summary
  changes: string[]; // 2-3 short plain lines (4-7 words each)
}

/**
 * To announce a new update in the bell icon popover, prepend a new entry at index 0.
 * New sign-ups always see the full past history; only the unread dot tracks the latest `id`.
 */
export const AUTHOR_NOTES: AuthorNote[] = [
  {
    id: '2026-12-29-smoother-update',
    date: 'Dec 29, 2026',
    version: 'v1.5',
    title: 'A smoother update',
    summary: 'Fresh polish and a few nice surprises to try.',
    changes: [
      'Your companion floats anywhere you go',
      'Cleaner calendar with mood dots',
      'Faster voice notes & smoother onboarding',
    ],
  },
  {
    id: '2026-12-28-spotify-home',
    date: 'Dec 28, 2026',
    version: 'v1.4',
    title: 'A calmer space',
    summary: 'Balanced pages and a softer Spotify look.',
    changes: [
      'Theme-matched Spotify & settings drawer',
      'Aligned Home cards & smooth Diary',
      'Author’s Notes in the bell menu',
    ],
  },
];
