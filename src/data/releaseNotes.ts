export interface AuthorNote {
  id: string; // e.g., '2026-12-28-spotify-home'
  date: string; // e.g., 'Dec 28, 2026'
  version?: string; // optional e.g., 'v1.4'
  title: string; // short headline
  summary: string; // 1-line friendly summary
  changes: string[]; // short plain-language bullet points
}

/**
 * To announce a new update in the bell icon popover, prepend a new entry at index 0.
 * Any user who hasn't seen its `id` yet will automatically get an unread dot on the bell icon.
 */
export const AUTHOR_NOTES: AuthorNote[] = [
  {
    id: '2026-12-28-spotify-home',
    date: 'Dec 28, 2026',
    version: 'v1.4',
    title: 'Calm Spotify Redesign & Aligned Home',
    summary: 'Spotify now blends into TheBook theme, Home cards align cleanly, and Author’s Notes live in the bell menu.',
    changes: [
      'Redesigned the Spotify page with theme-matched colors, a right-side settings drawer, and separate Overview, Insights, and Alarm sections.',
      'Added Today’s listening mood, Today’s top songs, listening rhythm bars, repeat rate, and clearer Spotify Alarm setup with countdowns and test chime.',
      'Fixed playlist track counts when Spotify omits totals by showing “Playlist · Owner” instead of a misleading 0 tracks.',
      'Aligned the Home page into a balanced two-row 7/5 desktop layout with zero floating height mismatch.',
      'Smoothed out the Deep Diary writing area by removing horizontal notebook lines.',
      'Added Author’s Notes right inside the bell popover alongside Reminders.',
    ],
  },
];
