import React, { useMemo } from 'react';
import { ExternalLink, Music } from 'lucide-react';
import type { SpotifySummary } from '../types';
import { computeSpotifyInsights } from '../utils/integrations';

const RHYTHM_META: Array<{ key: 'Morning' | 'Afternoon' | 'Evening' | 'Late night'; hours: string }> = [
  { key: 'Morning', hours: '5a–12p' },
  { key: 'Afternoon', hours: '12p–5p' },
  { key: 'Evening', hours: '5p–10p' },
  { key: 'Late night', hours: '10p–5a' },
];

export function SpotifyInsightsPanel({ summary }: { summary: SpotifySummary | null | undefined }) {
  const insights = useMemo(() => computeSpotifyInsights(summary), [summary]);

  if (!summary || summary.recentTracks.length === 0) {
    return (
      <section className="paper-card rounded-2xl p-6 text-center space-y-1.5">
        <p className="text-[15px] font-medium text-[var(--text-primary)]">
          No listening history synced yet
        </p>
        <p className="text-sm text-[var(--text-muted)]">
          Open the settings menu on the right and hit Sync now after listening on Spotify to see real patterns here.
        </p>
      </section>
    );
  }

  const maxArtistCount = Math.max(1, ...insights.topArtists.map((a) => a.count));
  const maxBucketCount = Math.max(1, ...Object.values(insights.hourBuckets));

  return (
    <div className="space-y-6">
      {/* Quick summary strip */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="paper-card rounded-2xl p-4 sm:p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Synced time
          </p>
          <p className="mt-1.5 font-mono text-2xl font-medium text-[var(--text-primary)] tabular-nums">
            {insights.totalRecentMinutes}m
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            Last {insights.totalPlaysCount} plays
          </p>
        </div>

        <div className="paper-card rounded-2xl p-4 sm:p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Unique artists
          </p>
          <p className="mt-1.5 font-mono text-2xl font-medium text-[var(--text-primary)] tabular-nums">
            {insights.uniqueArtistsCount}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            {insights.uniqueTracksCount} tracks
          </p>
        </div>

        <div className="paper-card rounded-2xl p-4 sm:p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Repeat rate
          </p>
          <p className="mt-1.5 font-mono text-2xl font-medium text-[var(--text-primary)] tabular-nums">
            {insights.repeatRatePercent}%
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
            Plays replayed
          </p>
        </div>

        <div className="paper-card rounded-2xl p-4 sm:p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Peak window
          </p>
          <p className="mt-1.5 font-serif text-xl sm:text-2xl font-medium text-[var(--accent-sage)] truncate">
            {insights.peakWindow || '—'}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
            Most active time
          </p>
        </div>
      </section>

      {/* Personal takeaway */}
      {insights.personalTakeaway && (
        <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-1.5">
          <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
            Personal takeaway
          </h3>
          <p className="text-[14px] sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
            {insights.personalTakeaway}
          </p>
        </section>
      )}

      {/* Analytical grid: Top Artists + Listening Rhythm */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 paper-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
              Top artists breakdown
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">Share of plays</span>
          </div>

          {insights.topArtists.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No artist counts available yet.</p>
          ) : (
            <div className="space-y-3.5">
              {insights.topArtists.map((artist, idx) => {
                const widthPct = Math.max(8, Math.round((artist.count / maxArtistCount) * 100));
                return (
                  <div key={artist.name} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                        {artist.name}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        {artist.count}× · {artist.sharePercent}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-paper-soft)]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          idx === 0 ? 'bg-[var(--accent-olive)]' : 'bg-[var(--accent-sage)]/80'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 paper-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
              Listening rhythm
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">Time of day</span>
          </div>

          <div className="grid grid-cols-4 gap-3 items-end pt-3 min-h-[156px]">
            {RHYTHM_META.map(({ key, hours }) => {
              const count = insights.hourBuckets[key];
              const heightPct = count > 0 ? Math.max(14, Math.round((count / maxBucketCount) * 100)) : 4;
              const isPeak = insights.peakWindow === key && count > 0;
              return (
                <div key={key} className="flex flex-col items-center gap-2">
                  <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {count}
                  </span>
                  <div className="flex h-24 w-full items-end justify-center">
                    <div
                      className={`w-full max-w-[38px] rounded-t-lg transition-all duration-500 ${
                        count === 0
                          ? 'bg-[var(--border-hairline)]'
                          : isPeak
                            ? 'bg-[var(--accent-olive)]'
                            : 'bg-[var(--accent-sage)]/60'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <div className="text-center leading-tight">
                    <p className={`text-[12px] font-medium ${isPeak ? 'text-[var(--accent-sage)]' : 'text-[var(--text-primary)]'}`}>
                      {key === 'Late night' ? 'Night' : key}
                    </p>
                    <p className="font-mono text-[10px] text-[var(--text-muted)]">{hours}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Most repeated tracks (>1 play only) */}
      <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
            Most repeated tracks
          </h3>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">Played 2+ times</span>
        </div>

        {insights.actuallyRepeatedTracks.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">
            Every song in your synced window was played once — wide variety lately.
          </p>
        ) : (
          <div className="space-y-2.5">
            {insights.actuallyRepeatedTracks.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3"
              >
                {t.imageUrl ? (
                  <img
                    src={t.imageUrl}
                    alt={`${t.name} album art`}
                    className="h-11 w-11 shrink-0 rounded-lg object-cover border border-[var(--border-hairline)]"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                    <Music className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">{t.name}</p>
                  <p className="truncate text-[12px] text-[var(--text-muted)]">{t.artist}</p>
                </div>
                <span className="shrink-0 rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--accent-sage)] tabular-nums">
                  {t.count}×
                </span>
                {t.url && (
                  <a
                    href={t.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${t.name} on Spotify`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--text-primary)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Genres (optional, only if Spotify returned them) */}
      {insights.genres.length > 0 && (
        <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-3">
          <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
            Genres (from Spotify artists)
          </h3>
          <div className="flex flex-wrap gap-2">
            {insights.genres.map((g) => (
              <span
                key={g}
                className="rounded-full border border-[var(--border-hairline)] bg-[var(--accent-olive-soft)] px-3 py-1 font-mono text-[12px] text-[var(--accent-sage)] capitalize"
              >
                {g}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
