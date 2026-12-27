import React, { useEffect, useState } from 'react';
import { AlarmClock, ExternalLink, Loader2, Music, Search, Trash2 } from 'lucide-react';
import type { SpotifyAlarm } from '../types';
import { getAuthHeaders } from '../lib/firebase';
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
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

export function SpotifyAlarmPanel({ uid, isConnected }: { uid?: string; isConnected: boolean }) {
  const [alarms, setAlarms] = useState<SpotifyAlarm[]>(() => readAlarms());
  const [syncState, setSyncState] = useState<CloudSyncState>('idle');
  const [syncMsg, setSyncMsg] = useState('');
  const [alarmTime, setAlarmTime] = useState('07:30');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [ringingAlarm, setRingingAlarm] = useState<SpotifyAlarm | null>(null);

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

  // Active-tab alarm watcher (honest fallback while app is open)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = todayISO();
      setAlarms((prev) => {
        let changed = false;
        const next = prev.map((a) => {
          if (a.enabled && a.time === hhmm && a.lastTriggeredDate !== today) {
            changed = true;
            setRingingAlarm(a);
            playGentleChime();
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(`Spotify Alarm: ${a.trackName}`, {
                  body: `${a.artist} — tap to open in Spotify.`,
                });
              } catch {
                // Non-fatal
              }
            }
            if (uid) {
              void updateSpotifyAlarmCloud(uid, a.id, { lastTriggeredDate: today }).catch(() => {});
            }
            return { ...a, lastTriggeredDate: today };
          }
          return a;
        });
        return changed ? next : prev;
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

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

  const addAlarm = (track: SearchTrack) => {
    const next: SpotifyAlarm = {
      id: `alm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      time: alarmTime,
      trackId: track.id,
      trackName: track.name,
      artist: track.artist,
      imageUrl: track.imageUrl || undefined,
      trackUrl: track.url,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    setAlarms((prev) => [next, ...prev]);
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
    setResults([]);
    setQuery('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
          Scheduled alarms
        </span>
        {uid && syncState !== 'idle' && (
          <span className="font-mono text-[11px] text-[var(--accent-sage)]">
            {syncState === 'synced' ? 'Synced' : syncState === 'syncing' ? 'Syncing...' : syncMsg || 'Offline'}
          </span>
        )}
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
        <strong>Browser limitation:</strong> Closed or locked browsers cannot guarantee Spotify autoplay. Alarms chime &amp; show a notification while TheBook is open, with a quick link to open your track. Web Playback SDK requires Spotify Premium.
      </div>

      {ringingAlarm && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] p-3.5"
        >
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-sage)]">
              Alarm ringing · {ringingAlarm.time}
            </p>
            <p className="text-[14px] font-medium text-[var(--text-primary)] truncate">
              {ringingAlarm.trackName} — {ringingAlarm.artist}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {ringingAlarm.trackUrl && (
              <a
                href={ringingAlarm.trackUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-3.5 py-1.5 text-xs font-medium text-white dark:text-[#090909]"
              >
                Open Spotify
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setRingingAlarm(null)}
              className="min-h-[38px] rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!isConnected ? (
        <p className="text-[13px] text-[var(--text-muted)]">
          Connect Spotify first to search tracks for alarms.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-4">
              <label htmlFor="spotify-alarm-time" className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Alarm time
              </label>
              <ScrollTimePicker
                id="spotify-alarm-time"
                value={alarmTime}
                onChange={setAlarmTime}
                ariaLabel="Spotify alarm time"
                className="mt-1.5"
              />
            </div>

            <form onSubmit={handleSearch} className="sm:col-span-8 flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search a song or artist..."
                  aria-label="Search Spotify tracks"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] pl-9 pr-3 py-2 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-50 whitespace-nowrap"
              >
                {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Search'}
              </button>
            </form>
          </div>

          {searchError && (
            <p className="text-xs text-[#c45c52] dark:text-[#e08b7e]">{searchError}</p>
          )}

          {results.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {results.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => addAlarm(t)}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-2.5 text-left hover:border-[var(--accent-sage)] transition-colors"
                >
                  {t.imageUrl ? (
                    <img src={t.imageUrl} alt="" className="h-9 w-9 rounded-lg object-cover shrink-0" />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-olive-soft)] text-[var(--accent-sage)] shrink-0">
                      <Music className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">{t.name}</p>
                    <p className="truncate text-[12px] text-[var(--text-muted)]">{t.artist}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--accent-sage)] shrink-0">Set {alarmTime}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {alarms.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
          {alarms.map((a) => (
            <div
              key={a.id}
              className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3"
            >
              <AlarmClock className={`h-4 w-4 shrink-0 ${a.enabled ? 'text-[var(--accent-sage)]' : 'text-[var(--text-muted)]'}`} />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[14px] font-medium text-[var(--text-primary)] tabular-nums">
                  {a.time} <span className="font-sans text-[13px] font-normal text-[var(--text-secondary)]">· {a.trackName}</span>
                </p>
                <p className="truncate text-[12px] text-[var(--text-muted)]">{a.artist}</p>
              </div>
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
                className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-medium ${
                  a.enabled
                    ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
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
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
