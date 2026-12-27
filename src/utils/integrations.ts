import type {
  IntegrationProvider,
  ScreenTimeAppEntry,
  ScreenTimeLog,
  SpotifySummary,
  StravaSummary,
} from '../types';

export interface PlatformScreenTimeCapability {
  platform: 'ios' | 'android' | 'desktop';
  label: string;
  osWideSupported: boolean;
  frameworkName: string;
  permissionNeeded: string;
  limitationReason: string;
  recommendedAction: string;
}

export function detectScreenTimePlatform(userAgent?: string): PlatformScreenTimeCapability {
  const ua = (
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : ''
  ).toLowerCase();

  if (/iphone|ipad|ipod/.test(ua)) {
    return {
      platform: 'ios',
      label: 'iPhone / iPad (iOS)',
      osWideSupported: false,
      frameworkName: 'Apple FamilyControls & DeviceActivity',
      permissionNeeded: 'Family Controls entitlement + user Screen Time authorization',
      limitationReason:
        'iOS web browsers cannot read system-wide Screen Time. Full device usage requires a native Swift companion app.',
      recommendedAction: 'Log daily usage manually here or track active time inside The Book.',
    };
  }

  if (/android/.test(ua)) {
    return {
      platform: 'android',
      label: 'Android',
      osWideSupported: false,
      frameworkName: 'Android UsageStatsManager',
      permissionNeeded: 'PACKAGE_USAGE_STATS special permission granted in Android Settings',
      limitationReason:
        'Mobile browsers cannot read Android UsageStatsManager data. OS-wide stats require a native Android companion app.',
      recommendedAction: 'Log daily usage manually here or track active time inside The Book.',
    };
  }

  return {
    platform: 'desktop',
    label: 'Desktop Browser',
    osWideSupported: false,
    frameworkName: 'Browser Page Visibility API (The Book only)',
    permissionNeeded: 'No OS-wide browser API exists on Windows, macOS, or Linux',
    limitationReason:
      'Desktop browsers can only measure time spent inside this web tab—not other apps or desktop windows.',
    recommendedAction: 'Use The Book session timer alongside optional manual daily totals.',
  };
}

export function formatMinutesCompact(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0.0 km';
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDurationSeconds(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

export function computeScreenFreeMinutes(totalScreenMinutes: number, wakingHours = 16): number {
  const wakingMins = wakingHours * 60;
  return Math.max(0, Math.min(1440, wakingMins - Math.max(0, Math.round(totalScreenMinutes))));
}

export function normalizeScreenTimeApps(apps: ScreenTimeAppEntry[]): ScreenTimeAppEntry[] {
  const byName = new Map<string, ScreenTimeAppEntry>();
  for (const item of apps) {
    const cleanName = String(item.appName || '').trim().slice(0, 60);
    const cleanMins = Math.max(0, Math.min(1440, Math.round(Number(item.minutes) || 0)));
    if (!cleanName || cleanMins <= 0) continue;
    const key = cleanName.toLowerCase();
    const existing = byName.get(key);
    if (existing) {
      existing.minutes = Math.min(1440, existing.minutes + cleanMins);
    } else {
      byName.set(key, {
        appName: cleanName,
        minutes: cleanMins,
        category: String(item.category || 'General').trim().slice(0, 40) || 'General',
      });
    }
  }
  return Array.from(byName.values())
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 20);
}

export function computeWeeklyScreenTimeStats(logs: ScreenTimeLog[]) {
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date)).slice(-7);
  if (sorted.length === 0) {
    return {
      averageMinutes: 0,
      totalMinutes: 0,
      totalScreenFreeMinutes: 0,
      topApps: [] as ScreenTimeAppEntry[],
      daysLogged: 0,
    };
  }
  const totalMinutes = sorted.reduce((acc, l) => acc + l.totalMinutes, 0);
  const totalScreenFreeMinutes = sorted.reduce((acc, l) => acc + l.screenFreeMinutes, 0);
  const appTotals = new Map<string, ScreenTimeAppEntry>();
  for (const log of sorted) {
    for (const app of log.apps || []) {
      const key = app.appName.toLowerCase();
      const prev = appTotals.get(key);
      if (prev) {
        prev.minutes += app.minutes;
      } else {
        appTotals.set(key, { ...app });
      }
    }
  }
  const topApps = Array.from(appTotals.values())
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5);

  return {
    averageMinutes: Math.round(totalMinutes / sorted.length),
    totalMinutes,
    totalScreenFreeMinutes,
    topApps,
    daysLogged: sorted.length,
  };
}

export function isSafeExternalUrl(raw: string, allowedHosts: string[]): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    return allowedHosts.some((host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

export function deduplicateSpotifyTracks<T extends { id: string; playedAt: string }>(tracks: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const t of tracks) {
    const key = `${t.id}:${t.playedAt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

export function deduplicateStravaActivities<T extends { id: string }>(activities: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const a of activities) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

export function computeSpotifyInsights(summary: SpotifySummary | null | undefined) {
  if (!summary || !summary.recentTracks.length) {
    return {
      topArtists: [] as Array<{ name: string; count: number }>,
      repeatedTracks: [] as Array<{ id: string; name: string; artist: string; count: number; imageUrl?: string; url: string }>,
      genres: summary?.genres || [],
      totalRecentMinutes: 0,
      uniqueTracksCount: 0,
      peakWindow: '',
    };
  }

  const artistCounts = new Map<string, number>();
  const trackCounts = new Map<string, { id: string; name: string; artist: string; count: number; imageUrl?: string; url: string }>();
  const hourBuckets = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };

  for (const t of summary.recentTracks) {
    if (t.artist && t.artist !== 'Unknown') {
      artistCounts.set(t.artist, (artistCounts.get(t.artist) || 0) + 1);
    }
    const prev = trackCounts.get(t.id);
    if (prev) {
      prev.count += 1;
    } else {
      trackCounts.set(t.id, {
        id: t.id,
        name: t.name,
        artist: t.artist,
        count: 1,
        imageUrl: t.imageUrl && t.imageUrl.startsWith('https://i.scdn.co/') ? t.imageUrl : undefined,
        url: t.url,
      });
    }
    if (t.playedAt) {
      const dt = new Date(t.playedAt);
      if (!Number.isNaN(dt.getTime())) {
        const h = dt.getHours();
        if (h >= 5 && h < 12) hourBuckets.Morning += 1;
        else if (h >= 12 && h < 17) hourBuckets.Afternoon += 1;
        else if (h >= 17 && h < 22) hourBuckets.Evening += 1;
        else hourBuckets.Night += 1;
      }
    }
  }

  const topArtists =
    summary.topArtists && summary.topArtists.length > 0
      ? summary.topArtists
      : Array.from(artistCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, count]) => ({ name, count }));

  const repeatedTracks = Array.from(trackCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const peakEntry = Object.entries(hourBuckets).sort((a, b) => b[1] - a[1])[0];
  const peakWindow = peakEntry && peakEntry[1] > 0 ? peakEntry[0] : '';

  return {
    topArtists,
    repeatedTracks,
    genres: summary.genres || [],
    totalRecentMinutes: summary.totalRecentMinutes,
    uniqueTracksCount: trackCounts.size,
    peakWindow,
  };
}

export function computeStravaWeeklyTrends(summary: StravaSummary | null | undefined, nowMs = Date.now()) {
  if (!summary || !summary.recentActivities.length) {
    return {
      thisWeekCount: 0,
      prevWeekCount: 0,
      thisWeekKm: 0,
      prevWeekKm: 0,
      thisWeekMinutes: 0,
      prevWeekMinutes: 0,
      countDelta: 0,
      kmDelta: 0,
      hasPrevWeekData: false,
      typeBreakdown: [] as Array<{ type: string; count: number }>,
    };
  }

  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const startThisWeek = nowMs - weekMs;
  const startPrevWeek = nowMs - 2 * weekMs;

  let thisWeekCount = 0;
  let prevWeekCount = 0;
  let thisWeekMeters = 0;
  let prevWeekMeters = 0;
  let thisWeekSeconds = 0;
  let prevWeekSeconds = 0;
  const typeCounts = new Map<string, number>();

  for (const act of summary.recentActivities) {
    const ts = new Date(act.startDate).getTime();
    if (!Number.isNaN(ts) && ts >= startThisWeek) {
      thisWeekCount += 1;
      thisWeekMeters += Number(act.distanceMeters) || 0;
      thisWeekSeconds += Number(act.movingTimeSeconds) || 0;
    } else if (!Number.isNaN(ts) && ts >= startPrevWeek && ts < startThisWeek) {
      prevWeekCount += 1;
      prevWeekMeters += Number(act.distanceMeters) || 0;
      prevWeekSeconds += Number(act.movingTimeSeconds) || 0;
    }
    const type = String(act.type || 'Activity').trim();
    typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
  }

  const thisWeekKm = Math.round((thisWeekMeters / 1000) * 10) / 10;
  const prevWeekKm = Math.round((prevWeekMeters / 1000) * 10) / 10;

  return {
    thisWeekCount,
    prevWeekCount,
    thisWeekKm,
    prevWeekKm,
    thisWeekMinutes: Math.round(thisWeekSeconds / 60),
    prevWeekMinutes: Math.round(prevWeekSeconds / 60),
    countDelta: thisWeekCount - prevWeekCount,
    kmDelta: Math.round((thisWeekKm - prevWeekKm) * 10) / 10,
    hasPrevWeekData: prevWeekCount > 0,
    typeBreakdown: Array.from(typeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({ type, count })),
  };
}

export function buildMiloConnectedContext(input: {
  spotify?: SpotifySummary | null;
  strava?: StravaSummary | null;
  todayScreenTime?: ScreenTimeLog | null;
}): string {
  const sections: string[] = [];

  if (input.spotify) {
    const playlistNames = input.spotify.playlists
      .slice(0, 5)
      .map((p) => p.name)
      .filter(Boolean);
    const recent = input.spotify.recentTracks
      .slice(0, 3)
      .map((t) => `${t.name} by ${t.artist}`);
    const parts: string[] = ['Spotify (connected):'];
    if (playlistNames.length) parts.push(`Playlists: ${playlistNames.join(', ')}.`);
    if (recent.length) parts.push(`Recently played: ${recent.join('; ')}.`);
    if (input.spotify.topArtist) parts.push(`Most recent artist: ${input.spotify.topArtist}.`);
    sections.push(parts.join(' '));
  }

  if (input.strava) {
    const actLines = input.strava.recentActivities
      .slice(0, 3)
      .map((a) => `${a.type}: ${a.name} (${formatDistanceKm(a.distanceMeters)}, ${formatDurationSeconds(a.movingTimeSeconds)})`);
    sections.push(
      `Strava (connected): ${input.strava.weeklyActivityCount} activities this week (${input.strava.weeklyDistanceKm.toFixed(1)} km, ${input.strava.weeklyDurationMinutes}m total).${actLines.length ? ` Recent: ${actLines.join('; ')}.` : ''}`,
    );
  }

  if (input.todayScreenTime) {
    const top = input.todayScreenTime.apps
      .slice(0, 3)
      .map((a) => `${a.appName} (${formatMinutesCompact(a.minutes)})`);
    sections.push(
      `Screen Time (${input.todayScreenTime.source}): ${formatMinutesCompact(input.todayScreenTime.totalMinutes)} logged today, ${formatMinutesCompact(input.todayScreenTime.screenFreeMinutes)} screen-free.${top.length ? ` Most used: ${top.join(', ')}.` : ''}`,
    );
  }

  return sections.join('\n');
}

export function formatRelativeSyncTime(iso: string): string {
  if (!iso) return 'Not synced yet';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Not synced yet';
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export const INTEGRATION_META: Record<
  IntegrationProvider,
  {
    name: string;
    shortDescription: string;
    permissions: string;
    syncModel: string;
  }
> = {
  spotify: {
    name: 'Spotify',
    shortDescription: 'Your music and focus playlists.',
    permissions: 'Read recently played tracks, private & collaborative playlists, and profile name.',
    syncModel: 'Manual refresh & background check while open (no Spotify webhooks).',
  },
  strava: {
    name: 'Strava',
    shortDescription: 'Your walks, runs and activities.',
    permissions: 'Read public profile and authorized activity summaries.',
    syncModel: 'Polls on refresh (respects Strava API rate limits).',
  },
  screentime: {
    name: 'Screen Time',
    shortDescription: 'Your daily digital habits.',
    permissions: 'Manual logs or future OS companion app (browser-tab time only on web).',
    syncModel: 'Synced across your devices via Firestore.',
  },
};
