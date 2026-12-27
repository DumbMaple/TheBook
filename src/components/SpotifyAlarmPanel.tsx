import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  BellRing,
  ExternalLink,
  Loader2,
  Music,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { SpotifyAlarm } from '../types';
import { getAuthHeaders } from '../lib/firebase';
import { getNextAlarmCountdown } from '../utils/integrations';
import { todayISO } from '../utils/planner';
import { ScrollTimePicker } from './ScrollTimePicker';
import {
  deleteSpotifyAlarmCloud,
  saveSpotifyAlarmCloud,
  subscribeSpotifyAlarmsCloud,
  updateSpotifyAlarmCloud,
  type CloudSyncState,
} from '../utils/cloudSync';

const ALARMS_KEY = 'the_book_spotify_alarms_v1';

type AlarmRepeat = 'once' | 'daily' | 'weekdays';

interface SearchTrack {
  id: string;
  name: string;
  artist: string;
  album: string;
  url: string;
  imageUrl?: string;
}

function readAlarms(): SpotifyAlarm[] {
  try {
    const raw = localStorage.getItem(ALARMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAlarms(alarms: SpotifyAlarm[]): void {
  try {
    localStorage.setItem(ALARMS_KEY, JSON.stringify(alarms.slice(0, 20)));
  } catch {
    // Ignore storage errors gracefully
  }
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 1.25);
  } catch {
    // Audio playback may be blocked prior to user interaction
  }
}

function formatRepeatLabel(repeat?: AlarmRepeat): string {
  if (repeat === 'daily') return 'Daily';
  if (repeat === 'weekdays') return 'Weekdays';
  return 'Once';
}

function shouldRingToday(alarm: SpotifyAlarm, now: Date): boolean {
  const repeat = alarm.repeat || 'once';
  if (repeat === 'weekdays') {
    const dow = now.getDay();
    if (dow === 0 || dow === 6) return false;
  }
  return true;
}

export function SpotifyAlarmPanel({ uid, isConnected }: { uid?: string; isConnected: boolean }) {
  const [alarms, setAlarms] = useState<SpotifyAlarm[]>(() => readAlarms());
  const [syncState, setSyncState] = useState<CloudSyncState>('idle');
  const [syncMsg, setSyncMsg] = useState('');
  const [alarmTime, setAlarmTime] = useState('07:30');
  const [alarmLabel, setAlarmLabel] = useState('');
  const [repeat, setRepeat] = useState<AlarmRepeat>('once');
  const [selectedTrack, setSelectedTrack] = useState<SearchTrack | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [ringingAlarm, setRingingAlarm] = useState<SpotifyAlarm | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    writeAlarms(alarms);
  }, [alarms]);

  useEffect(() => {
    if (!uid) {
      setSyncState('idle');
      return;
    }
    const unsub = subscribeSpotifyAlarmsCloud(
      uid,
      (remote) => {
        setAlarms((prev) => {
          const remoteIds = new Set(remote.map((r) => r.id));
          const merged = [...remote, ...prev.filter((p) => !remoteIds.has(p.id))];
          merged.sort((a, b) => a.time.localeCompare(b.time));
          return merged;
        });
      },
      (state, msg) => {
        setSyncState(state);
        setSyncMsg(msg || '');
      },
    );
    return unsub;
  }, [uid]);

  // Active-tab alarm watcher + countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setNowTick(now.getTime());
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = todayISO();
      setAlarms((prev) => {
        let changed = false;
        const next = prev.map((a) => {
          if (
            a.enabled &&
            a.time === hhmm &&
            a.lastTriggeredDate !== today &&
            shouldRingToday(a, now)
          ) {
            changed = true;
            setRingingAlarm(a);
            playGentleChime();
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(a.label ? `${a.label}: ${a.trackName}` : `Spotify Alarm: ${a.trackName}`, {
                  body: `${a.artist} — tap to open in Spotify.`,
                });
              } catch {
                // Non-fatal
              }
            }
            const nextEnabled = (a.repeat || 'once') === 'once' ? false : a.enabled;
            if (uid) {
              void updateSpotifyAlarmCloud(uid, a.id, {
                lastTriggeredDate: today,
                enabled: nextEnabled,
              }).catch(() => {});
            }
            return { ...a, lastTriggeredDate: today, enabled: nextEnabled };
          }
          return a;
        });
        return changed ? next : prev;
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, [uid]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    setSearching(true);
    setSearchError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/integrations/spotify/search?q=${encodeURIComponent(clean)}`, {
        headers,
      });
      const data = (await res.json()) as { tracks?: SearchTrack[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not search Spotify.');
      setResults(Array.isArray(data.tracks) ? data.tracks : []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Spotify search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveAlarm = () => {
    if (!selectedTrack) return;
    const next: SpotifyAlarm = {
      id: `alm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      time: alarmTime,
      ...(alarmLabel.trim() ? { label: alarmLabel.trim().slice(0, 50) } : {}),
      repeat,
      trackId: selectedTrack.id,
      trackName: selectedTrack.name,
      artist: selectedTrack.artist,
      ...(selectedTrack.imageUrl ? { imageUrl: selectedTrack.imageUrl } : {}),
      trackUrl: selectedTrack.url,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    setAlarms((prev) => [...prev, next].sort((a, b) => a.time.localeCompare(b.time)));
    if (uid) {
      setSyncState('syncing');
      void saveSpotifyAlarmCloud(uid, next)
        .then(() => {
          setSyncState('synced');
          setSyncMsg('');
        })
        .catch(() => {
          setSyncState('error');
          setSyncMsg('Sync paused');
        });
    }
    setSelectedTrack(null);
    setAlarmLabel('');
    setRepeat('once');
    setResults([]);
    setQuery('');
  };

  const handleTestChime = () => {
    playGentleChime();
  };

  const nowDate = new Date(nowTick);

  return (
    <div className="space-y-6">
      {/* Friendly explainer card */}
      <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-3.5">
        <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
          How Spotify Alarm works
        </h3>
        <ol className="space-y-2 text-[14px] leading-relaxed text-[var(--text-secondary)] list-decimal pl-5">
          <li>Pick a wake or focus time, add an optional label, and choose a song from Spotify.</li>
          <li>
            Keep TheBook open in a browser tab or installed PWA window—when it&apos;s time, an in-app chime plays with a notification and a one-tap <strong>Open in Spotify</strong> button.
          </li>
          <li>
            Closed browsers or locked phones block automatic music playback, and in-browser Web Playback SDK requires <strong>Spotify Premium</strong>.
          </li>
        </ol>
      </section>

      {ringingAlarm && (
        <section
          role="alert"
          className="paper-card rounded-2xl border border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
              Alarm ringing · {ringingAlarm.time}
            </p>
            <p className="text-[15px] font-medium text-[var(--text-primary)] truncate">
              {ringingAlarm.label ? `${ringingAlarm.label} — ` : ''}
              {ringingAlarm.trackName}
            </p>
            <p className="text-[13px] text-[var(--text-secondary)] truncate">{ringingAlarm.artist}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {ringingAlarm.trackUrl && (
              <a
                href={ringingAlarm.trackUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909]"
              >
                Play on Spotify
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setRingingAlarm(null)}
              className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      {/* Create alarm card */}
      <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
            Create alarm
          </h3>
          {uid && syncState !== 'idle' && (
            <span className="font-mono text-[11px] text-[var(--accent-sage)]">
              {syncState === 'synced' ? 'Synced' : syncState === 'syncing' ? 'Syncing...' : syncMsg || 'Offline'}
            </span>
          )}
        </div>

        {!isConnected ? (
          <p className="text-sm text-[var(--text-muted)]">
            Connect Spotify first to search tracks for alarms.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-4">
                <label
                  htmlFor="spotify-alarm-time"
                  className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Time
                </label>
                <ScrollTimePicker
                  id="spotify-alarm-time"
                  value={alarmTime}
                  onChange={setAlarmTime}
                  ariaLabel="Spotify alarm time"
                  className="mt-1.5"
                />
              </div>

              <div className="sm:col-span-8">
                <label
                  htmlFor="spotify-alarm-label"
                  className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Optional label
                </label>
                <input
                  id="spotify-alarm-label"
                  type="text"
                  value={alarmLabel}
                  onChange={(e) => setAlarmLabel(e.target.value)}
                  maxLength={50}
                  placeholder="Morning start, Deep focus..."
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Repeat
              </p>
              <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1">
                {(['once', 'daily', 'weekdays'] as AlarmRepeat[]).map((opt) => {
                  const active = repeat === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setRepeat(opt)}
                      className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--bg-paper-solid)] text-[var(--accent-sage)] shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {formatRepeatLabel(opt)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <label
                htmlFor="spotify-alarm-search"
                className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]"
              >
                Spotify song
              </label>

              {selectedTrack ? (
                <div className="flex items-center gap-3 rounded-xl border border-[var(--accent-sage)]/50 bg-[var(--accent-olive-soft)] p-3">
                  {selectedTrack.imageUrl ? (
                    <img
                      src={selectedTrack.imageUrl}
                      alt={`${selectedTrack.name} album art`}
                      className="h-11 w-11 rounded-lg object-cover shrink-0 border border-[var(--border-hairline)]"
                    />
                  ) : (
                    <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--bg-paper-solid)] text-[var(--accent-sage)] shrink-0">
                      <Music className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                      {selectedTrack.name}
                    </p>
                    <p className="truncate text-[12px] text-[var(--text-secondary)]">
                      {selectedTrack.artist}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTrack(null)}
                    aria-label="Choose a different song"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-solid)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSearch} className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      id="spotify-alarm-search"
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search a song or artist..."
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] pl-9 pr-3 py-2 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching || !query.trim()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)] disabled:opacity-50 whitespace-nowrap"
                  >
                    {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Search'}
                  </button>
                </form>
              )}

              {searchError && (
                <p className="text-xs text-[#c45c52] dark:text-[#e08b7e]">{searchError}</p>
              )}

              {!selectedTrack && results.length > 0 && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1 pt-1">
                  {results.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTrack(t);
                        setResults([]);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-2.5 text-left hover:border-[var(--accent-sage)] transition-colors"
                    >
                      {t.imageUrl ? (
                        <img src={t.imageUrl} alt="" className="h-10 w-10 rounded-lg object-cover shrink-0" />
                      ) : (
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-olive-soft)] text-[var(--accent-sage)] shrink-0">
                          <Music className="h-4 w-4" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">{t.name}</p>
                        <p className="truncate text-[12px] text-[var(--text-muted)]">{t.artist}</p>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--accent-sage)] shrink-0">Select</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={handleTestChime}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <BellRing className="h-3.5 w-3.5" />
                Test chime
              </button>
              <button
                type="button"
                disabled={!selectedTrack}
                onClick={handleSaveAlarm}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-5 py-2 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-45"
              >
                Save alarm
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Saved alarms list */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
            Saved alarms ({alarms.length})
          </h3>
        </div>

        {alarms.length === 0 ? (
          <div className="paper-card rounded-2xl p-6 text-center text-sm text-[var(--text-muted)]">
            No alarms saved yet. Pick a time and a song above to set one.
          </div>
        ) : (
          <div className="space-y-3">
            {alarms.map((a) => {
              const countdown = a.enabled ? getNextAlarmCountdown(a.time, a.repeat || 'once', nowDate) : 'Paused';
              return (
                <article
                  key={a.id}
                  className="paper-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {a.imageUrl ? (
                      <img
                        src={a.imageUrl}
                        alt=""
                        className="h-12 w-12 rounded-xl object-cover shrink-0 border border-[var(--border-hairline)]"
                      />
                    ) : (
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)] shrink-0">
                        <AlarmClock className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="font-mono text-2xl font-medium text-[var(--text-primary)] tabular-nums leading-none">
                          {a.time}
                        </span>
                        <span className="rounded-full bg-[var(--accent-olive-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-sage)]">
                          {formatRepeatLabel(a.repeat)}
                        </span>
                        <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {countdown}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[14px] font-medium text-[var(--text-primary)] truncate">
                        {a.label ? `${a.label} · ` : ''}
                        {a.trackName}
                      </p>
                      <p className="text-[12px] text-[var(--text-muted)] truncate">{a.artist}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 sm:justify-end">
                    <button
                      type="button"
                      onClick={handleTestChime}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      Test chime
                    </button>
                    {a.trackUrl && (
                      <a
                        href={a.trackUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Open in Spotify
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextEnabled = !a.enabled;
                        setAlarms((prev) =>
                          prev.map((item) => (item.id === a.id ? { ...item, enabled: nextEnabled } : item)),
                        );
                        if (uid) {
                          void updateSpotifyAlarmCloud(uid, a.id, { enabled: nextEnabled }).catch(() => {});
                        }
                      }}
                      className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        a.enabled
                          ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {a.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAlarms((prev) => prev.filter((item) => item.id !== a.id));
                        if (uid) {
                          void deleteSpotifyAlarmCloud(uid, a.id).catch(() => {});
                        }
                      }}
                      aria-label={`Delete alarm ${a.time}`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
