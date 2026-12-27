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

export function formatSpotifyPlaylistMeta(playlist: { trackCount?: number | null; owner: string }): string {
  const owner = playlist.owner || 'You';
  if (typeof playlist.trackCount === 'number' && Number.isFinite(playlist.trackCount) && playlist.trackCount > 0) {
    return `${playlist.trackCount} ${playlist.trackCount === 1 ? 'track' : 'tracks'} · ${owner}`;
  }
  return `Playlist · ${owner}`;
}

export function describeSpotifyScopes(scopes: string[]): string[] {
  const map: Record<string, string> = {
    'user-read-recently-played': 'View recently played tracks',
    'playlist-read-private': 'Read your private playlists',
    'playlist-read-collaborative': 'Read collaborative playlists',
    'user-read-private': 'Read your Spotify display name & profile',
  };
  const out: string[] = [];
  for (const s of scopes) {
    const label = map[s];
    if (label && !out.includes(label)) out.push(label);
  }
  return out.length > 0 ? out : ['Basic Spotify account & listening summary access'];
}

export function getLocalDateKey(isoOrDate: string | Date): string {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export interface GroupedSpotifyTrack {
  id: string;
  name: string;
  artist: string;
  count: number;
  imageUrl?: string;
  url: string;
  latestPlayedAt: string;
}

export function groupSpotifyTracksByToday(
  recentTracks: SpotifySummary['recentTracks'] | undefined,
  todayDateKey: string = getLocalDateKey(new Date()),
): { todayTop: GroupedSpotifyTrack[]; earlierListens: GroupedSpotifyTrack[] } {
  if (!recentTracks || recentTracks.length === 0) {
    return { todayTop: [], earlierListens: [] };
  }

  const todayMap = new Map<string, GroupedSpotifyTrack>();
  const earlierMap = new Map<string, GroupedSpotifyTrack>();

  for (const t of recentTracks) {
    const trackKey = getLocalDateKey(t.playedAt);
    const targetMap = trackKey === todayDateKey ? todayMap : earlierMap;
    const prev = targetMap.get(t.id);
    const safeImg = t.imageUrl && t.imageUrl.startsWith('https://i.scdn.co/') ? t.imageUrl : undefined;
    if (prev) {
      prev.count += 1;
      if (t.playedAt > prev.latestPlayedAt) prev.latestPlayedAt = t.playedAt;
    } else {
      targetMap.set(t.id, {
        id: t.id,
        name: t.name,
        artist: t.artist,
        count: 1,
        imageUrl: safeImg,
        url: t.url,
        latestPlayedAt: t.playedAt,
      });
    }
  }

  const todayTop = Array.from(todayMap.values()).sort(
    (a, b) => b.count - a.count || b.latestPlayedAt.localeCompare(a.latestPlayedAt),
  );
  const earlierListens = Array.from(earlierMap.values())
    .sort((a, b) => b.latestPlayedAt.localeCompare(a.latestPlayedAt))
    .slice(0, 6);

  return { todayTop, earlierListens };
}

export function deriveListeningMoodCue(
  summary: SpotifySummary | null | undefined,
  todayDateKey: string = getLocalDateKey(new Date()),
): { label: string; reason: string } {
  const tracks = summary?.recentTracks || [];
  if (tracks.length === 0) {
    return {
      label: 'Quiet so far',
      reason: 'Sync after listening to see a mood cue based on your play times and rotation.',
    };
  }

  const todayTracks = tracks.filter((t) => getLocalDateKey(t.playedAt) === todayDateKey);
  const sample = todayTracks.length > 0 ? todayTracks : tracks;
  const scopeLabel = todayTracks.length > 0 ? 'today' : 'recently';

  const buckets = { Morning: 0, Afternoon: 0, Evening: 0, 'Late night': 0 };
  const artistSet = new Set<string>();
  const trackCounts = new Map<string, number>();

  for (const t of sample) {
    if (t.artist && t.artist !== 'Unknown') artistSet.add(t.artist);
    trackCounts.set(t.id, (trackCounts.get(t.id) || 0) + 1);
    const dt = new Date(t.playedAt);
    if (!Number.isNaN(dt.getTime())) {
      const h = dt.getHours();
      if (h >= 5 && h < 12) buckets.Morning += 1;
      else if (h >= 12 && h < 17) buckets.Afternoon += 1;
      else if (h >= 17 && h < 22) buckets.Evening += 1;
      else buckets['Late night'] += 1;
    }
  }

  const repeatPlays = Array.from(trackCounts.values()).filter((c) => c > 1).length;
  const artistVariety = sample.length > 0 ? artistSet.size / sample.length : 0;
  const playlistNames = (summary?.playlists || []).map((p) => p.name.toLowerCase()).join(' ');
  const peakEntry = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0];
  const peak = peakEntry && peakEntry[1] > 0 ? peakEntry[0] : '';

  const hasFocusCue = /\b(focus|study|deep|work|lo[- ]?fi|ambient|calm|chill|sleep|night|acoustic|piano)\b/.test(
    playlistNames,
  );
  const hasUpbeatCue = /\b(gym|run|workout|party|hype|upbeat|dance|energy|drive)\b/.test(playlistNames);

  if (peak === 'Late night' && repeatPlays > 0) {
    return {
      label: 'Late-night mellow loop',
      reason: `Based on ${sample.length} plays ${scopeLabel}, mostly late night with ${repeatPlays} repeated ${repeatPlays === 1 ? 'track' : 'tracks'}.`,
    };
  }
  if (peak === 'Late night') {
    return {
      label: 'After-hours unwind',
      reason: `Based on ${sample.length} plays ${scopeLabel}, peaking late night across ${artistSet.size} ${artistSet.size === 1 ? 'artist' : 'artists'}.`,
    };
  }
  if (repeatPlays >= 2 || (sample.length >= 4 && artistVariety <= 0.35)) {
    return {
      label: 'Focused & steady',
      reason: `Based on ${sample.length} plays ${scopeLabel}, sticking close to ${artistSet.size} ${artistSet.size === 1 ? 'artist' : 'artists'} with familiar repeats.`,
    };
  }
  if (artistVariety >= 0.75 && hasUpbeatCue) {
    return {
      label: 'Upbeat mix',
      reason: `Based on ${sample.length} plays ${scopeLabel} across ${artistSet.size} artists and energetic playlist themes.`,
    };
  }
  if (artistVariety >= 0.75) {
    return {
      label: 'Wide-ranging mix',
      reason: `Based on ${sample.length} plays ${scopeLabel} spanning ${artistSet.size} different artists with few repeats.`,
    };
  }
  if (hasFocusCue) {
    return {
      label: 'Calm background flow',
      reason: `Based on ${sample.length} plays ${scopeLabel}${peak ? `, mostly ${peak.toLowerCase()}` : ''}, alongside calm/focus playlists.`,
    };
  }
  if (peak === 'Morning') {
    return {
      label: 'Easy morning rhythm',
      reason: `Based on ${sample.length} morning plays ${scopeLabel} across ${artistSet.size} ${artistSet.size === 1 ? 'artist' : 'artists'}.`,
    };
  }
  return {
    label: 'Balanced listening',
    reason: `Based on ${sample.length} plays ${scopeLabel} across ${artistSet.size} ${artistSet.size === 1 ? 'artist' : 'artists'}${peak ? `, peaking ${peak.toLowerCase()}` : ''}.`,
  };
}

export function getNextAlarmCountdown(
  timeHHmm: string,
  repeat: 'once' | 'daily' | 'weekdays' = 'once',
  now: Date = new Date(),
): string {
  const [hStr, mStr] = String(timeHHmm || '07:30').split(':');
  const hh = Math.max(0, Math.min(23, Number(hStr) || 0));
  const mm = Math.max(0, Math.min(59, Number(mStr) || 0));

  for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset,
      hh,
      mm,
      0,
      0,
    );
    if (candidate.getTime() <= now.getTime()) continue;
    const dow = candidate.getDay();
    if (repeat === 'weekdays' && (dow === 0 || dow === 6)) continue;

    const diffMins = Math.max(1, Math.ceil((candidate.getTime() - now.getTime()) / 60000));
    const days = Math.floor(diffMins / (60 * 24));
    const hrs = Math.floor((diffMins % (60 * 24)) / 60);
    const mins = diffMins % 60;
    if (days >= 1) return `Rings in ${days}d ${hrs}h`;
    if (hrs >= 1) return mins > 0 ? `Rings in ${hrs}h ${mins}m` : `Rings in ${hrs}h`;
    return `Rings in ${mins}m`;
  }
  return '';
}

export function computeSpotifyInsights(summary: SpotifySummary | null | undefined) {
  const emptyBuckets = { Morning: 0, Afternoon: 0, Evening: 0, 'Late night': 0 };
  if (!summary || !summary.recentTracks.length) {
    return {
      topArtists: [] as Array<{ name: string; count: number; sharePercent: number }>,
      repeatedTracks: [] as Array<{ id: string; name: string; artist: string; count: number; imageUrl?: string; url: string }>,
      actuallyRepeatedTracks: [] as Array<{ id: string; name: string; artist: string; count: number; imageUrl?: string; url: string }>,
      genres: summary?.genres || [],
      totalRecentMinutes: 0,
      uniqueTracksCount: 0,
      uniqueArtistsCount: 0,
      repeatRatePercent: 0,
      totalPlaysCount: 0,
      hourBuckets: emptyBuckets,
      peakWindow: '',
      personalTakeaway: '',
    };
  }

  const totalPlaysCount = summary.recentTracks.length;
  const artistCounts = new Map<string, number>();
  const trackCounts = new Map<string, { id: string; name: string; artist: string; count: number; imageUrl?: string; url: string }>();
  const hourBuckets = { Morning: 0, Afternoon: 0, Evening: 0, 'Late night': 0 };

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
        else hourBuckets['Late night'] += 1;
      }
    }
  }

  const rawTopArtists =
    summary.topArtists && summary.topArtists.length > 0
      ? summary.topArtists
      : Array.from(artistCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, count]) => ({ name, count }));

  const topArtists = rawTopArtists.slice(0, 5).map((a) => ({
    name: a.name,
    count: a.count,
    sharePercent: totalPlaysCount > 0 ? Math.round((a.count / totalPlaysCount) * 100) : 0,
  }));

  const sortedTracks = Array.from(trackCounts.values()).sort((a, b) => b.count - a.count);
  const repeatedTracks = sortedTracks.slice(0, 5);
  const actuallyRepeatedTracks = sortedTracks.filter((t) => t.count > 1).slice(0, 5);

  const uniqueTracksCount = trackCounts.size;
  const uniqueArtistsCount = artistCounts.size;
  const repeatRatePercent =
    totalPlaysCount > 0
      ? Math.max(0, Math.round(((totalPlaysCount - uniqueTracksCount) / totalPlaysCount) * 100))
      : 0;

  const peakEntry = Object.entries(hourBuckets).sort((a, b) => b[1] - a[1])[0];
  const peakWindow = peakEntry && peakEntry[1] > 0 ? peakEntry[0] : '';

  const topArtistEntry = topArtists[0];
  const artistSentence =
    topArtistEntry && topArtistEntry.sharePercent >= 25
      ? `You leaned heavily into ${topArtistEntry.name} (${topArtistEntry.sharePercent}% of your recent ${totalPlaysCount} plays).`
      : `You explored widely across ${uniqueArtistsCount} artists in your last ${totalPlaysCount} plays.`;
  const timeSentence = peakWindow
    ? `Most of your listening happened in the ${peakWindow.toLowerCase()}, with ${repeatRatePercent}% of plays being replays.`
    : `${repeatRatePercent}% of your recent plays were replays.`;

  return {
    topArtists,
    repeatedTracks,
    actuallyRepeatedTracks,
    genres: summary.genres || [],
    totalRecentMinutes: summary.totalRecentMinutes,
    uniqueTracksCount,
    uniqueArtistsCount,
    repeatRatePercent,
    totalPlaysCount,
    hourBuckets,
    peakWindow,
    personalTakeaway: `${artistSentence} ${timeSentence}`,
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
