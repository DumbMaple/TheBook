import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMiloConnectedContext,
  computeScreenFreeMinutes,
  computeWeeklyScreenTimeStats,
  deduplicateSpotifyTracks,
  deduplicateStravaActivities,
  detectScreenTimePlatform,
  formatDistanceKm,
  formatDurationSeconds,
  formatMinutesCompact,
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
