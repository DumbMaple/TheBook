import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMiloConnectedContext,
  computeScreenFreeMinutes,
  computeSpotifyInsights,
  computeWeeklyScreenTimeStats,
  deduplicateSpotifyTracks,
  deduplicateStravaActivities,
  deriveListeningMoodCue,
  detectScreenTimePlatform,
  formatDistanceKm,
  formatDurationSeconds,
  formatMinutesCompact,
  formatSpotifyPlaylistMeta,
  getNextAlarmCountdown,
  groupSpotifyTracksByToday,
  isSafeExternalUrl,
  normalizeScreenTimeApps,
} from './integrations';

test('detectScreenTimePlatform identifies ios, android, and desktop honestly', () => {
  const ios = detectScreenTimePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)');
  assert.equal(ios.platform, 'ios');
  assert.equal(ios.osWideSupported, false);
  assert.match(ios.frameworkName, /DeviceActivity/);

  const android = detectScreenTimePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)');
  assert.equal(android.platform, 'android');
  assert.equal(android.osWideSupported, false);
  assert.match(android.frameworkName, /UsageStatsManager/);

  const desktop = detectScreenTimePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)');
  assert.equal(desktop.platform, 'desktop');
  assert.equal(desktop.osWideSupported, false);
});

test('format helpers format time and distance accurately', () => {
  assert.equal(formatMinutesCompact(45), '45m');
  assert.equal(formatMinutesCompact(120), '2h');
  assert.equal(formatMinutesCompact(135), '2h 15m');
  assert.equal(formatDistanceKm(5430), '5.4 km');
  assert.equal(formatDurationSeconds(3900), '1h 5m');
  assert.equal(computeScreenFreeMinutes(180, 16), 780);
});

test('normalizeScreenTimeApps merges duplicates and sorts descending', () => {
  const out = normalizeScreenTimeApps([
    { appName: 'YouTube', minutes: 40, category: 'Video' },
    { appName: 'youtube', minutes: 20, category: 'Video' },
    { appName: 'Slack', minutes: 90, category: 'Work' },
    { appName: '', minutes: 10, category: 'Other' },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].appName, 'Slack');
  assert.equal(out[0].minutes, 90);
  assert.equal(out[1].minutes, 60);
});

test('deduplication helpers prevent duplicate Spotify tracks and Strava activities', () => {
  const tracks = deduplicateSpotifyTracks([
    { id: 't1', playedAt: '2026-12-26T10:00:00Z' },
    { id: 't1', playedAt: '2026-12-26T10:00:00Z' },
    { id: 't2', playedAt: '2026-12-26T10:05:00Z' },
  ]);
  assert.equal(tracks.length, 2);

  const acts = deduplicateStravaActivities([
    { id: 'a1' },
    { id: 'a1' },
    { id: 'a2' },
  ]);
  assert.equal(acts.length, 2);
});

test('isSafeExternalUrl blocks javascript and untrusted domains', () => {
  assert.equal(isSafeExternalUrl('https://open.spotify.com/playlist/123', ['open.spotify.com']), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)', ['open.spotify.com']), false);
  assert.equal(isSafeExternalUrl('https://evil.example.com/playlist/123', ['open.spotify.com']), false);
  assert.equal(isSafeExternalUrl('http://open.spotify.com/playlist/123', ['open.spotify.com']), false);
});

test('computeWeeklyScreenTimeStats and buildMiloConnectedContext summarize only real data', () => {
  const stats = computeWeeklyScreenTimeStats([
    {
      id: '2026-12-25',
      date: '2026-12-25',
      totalMinutes: 120,
      screenFreeMinutes: 840,
      source: 'manual',
      apps: [{ appName: 'Docs', minutes: 60, category: 'Work' }],
      updatedAt: '2026-12-25T20:00:00Z',
    },
    {
      id: '2026-12-26',
      date: '2026-12-26',
      totalMinutes: 180,
      screenFreeMinutes: 780,
      source: 'manual',
      apps: [{ appName: 'Docs', minutes: 90, category: 'Work' }],
      updatedAt: '2026-12-26T20:00:00Z',
    },
  ]);
  assert.equal(stats.averageMinutes, 150);
  assert.equal(stats.topApps[0].minutes, 150);

  const ctx = buildMiloConnectedContext({
    strava: {
      athleteName: 'Sam',
      recentActivities: [
        { id: '1', name: 'Morning walk', type: 'Walk', distanceMeters: 3000, movingTimeSeconds: 1800, startDate: '2026-12-26T08:00:00Z' },
      ],
      weeklyActivityCount: 1,
      weeklyDistanceKm: 3.0,
      weeklyDurationMinutes: 30,
      weeklyTypes: { Walk: 1 },
    },
  });
  assert.match(ctx, /Strava \(connected\)/);
  assert.doesNotMatch(ctx, /Spotify/);
  assert.doesNotMatch(ctx, /Screen Time/);
});

test('spotify playlist metadata avoids misleading 0 tracks', () => {
  assert.equal(formatSpotifyPlaylistMeta({ trackCount: 24, owner: 'Maple' }), '24 tracks · Maple');
  assert.equal(formatSpotifyPlaylistMeta({ trackCount: 1, owner: 'Maple' }), '1 track · Maple');
  assert.equal(formatSpotifyPlaylistMeta({ trackCount: 0, owner: 'Maple' }), 'Playlist · Maple');
  assert.equal(formatSpotifyPlaylistMeta({ trackCount: null, owner: 'Spotify' }), 'Playlist · Spotify');
  assert.equal(formatSpotifyPlaylistMeta({ trackCount: undefined, owner: 'You' }), 'Playlist · You');
});

test('spotify today grouping, insights, and mood cue use real data only', () => {
  const sampleSummary = {
    accountName: 'Maple',
    totalRecentMinutes: 12,
    topArtist: 'Artist A',
    playlists: [{ id: 'p1', name: 'Late Night Calm', trackCount: null, url: '', owner: 'Maple' }],
    recentTracks: [
      { id: 't1', name: 'Song One', artist: 'Artist A', album: 'A1', playedAt: '2026-12-28T00:15:00', url: '', durationMs: 180000 },
      { id: 't1', name: 'Song One', artist: 'Artist A', album: 'A1', playedAt: '2026-12-28T00:40:00', url: '', durationMs: 180000 },
      { id: 't2', name: 'Song Two', artist: 'Artist B', album: 'B1', playedAt: '2026-12-28T01:05:00', url: '', durationMs: 180000 },
      { id: 't3', name: 'Old Song', artist: 'Artist C', album: 'C1', playedAt: '2026-12-27T14:00:00', url: '', durationMs: 180000 },
    ],
  };

  const grouped = groupSpotifyTracksByToday(sampleSummary.recentTracks, '2026-12-28');
  assert.equal(grouped.todayTop.length, 2);
  assert.equal(grouped.todayTop[0].id, 't1');
  assert.equal(grouped.todayTop[0].count, 2);
  assert.equal(grouped.earlierListens.length, 1);
  assert.equal(grouped.earlierListens[0].id, 't3');

  const insights = computeSpotifyInsights(sampleSummary);
  assert.equal(insights.totalPlaysCount, 4);
  assert.equal(insights.uniqueTracksCount, 3);
  assert.equal(insights.uniqueArtistsCount, 3);
  assert.equal(insights.repeatRatePercent, 25);
  assert.equal(insights.actuallyRepeatedTracks.length, 1);
  assert.equal(insights.peakWindow, 'Late night');
  assert.match(insights.personalTakeaway, /Artist A/);

  const mood = deriveListeningMoodCue(sampleSummary, '2026-12-28');
  assert.equal(mood.label, 'Late-night mellow loop');
  assert.match(mood.reason, /today/i);
});

test('getNextAlarmCountdown handles once, daily, and weekdays', () => {
  const mondayMorning = new Date(2026, 11, 28, 7, 0, 0); // Mon Dec 28, 2026 07:00
  assert.equal(getNextAlarmCountdown('08:30', 'once', mondayMorning), 'Rings in 1h 30m');
  assert.equal(getNextAlarmCountdown('06:00', 'daily', mondayMorning), 'Rings in 23h');

  const fridayNight = new Date(2026, 11, 25, 22, 0, 0); // Fri Dec 25, 2026 22:00
  assert.equal(getNextAlarmCountdown('08:00', 'weekdays', fridayNight), 'Rings in 2d 10h');
});
