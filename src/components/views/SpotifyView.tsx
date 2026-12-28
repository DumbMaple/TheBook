import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ExternalLink, Loader2, Menu, Music, RefreshCw, X } from 'lucide-react';
import type { ConnectedAppRecord } from '../../types';
import {
  deriveListeningMoodCue,
  describeSpotifyScopes,
  formatRelativeSyncTime,
  formatSpotifyPlaylistMeta,
  getLocalDateKey,
  groupSpotifyTracksByToday,
} from '../../utils/integrations';
import { SpotifyIcon } from '../IntegrationIcons';
import { ScrollReveal } from '../MotionPrimitives';
import { SpotifyInsightsPanel } from '../SpotifyInsightsPanel';
import { SpotifyAlarmPanel } from '../SpotifyAlarmPanel';
import {
  SpotifyAccessGate,
  type SpotifyAccessStatusPayload,
} from '../SpotifyAccessGate';
import { SpotifyOwnerRequestsPanel } from '../SpotifyOwnerRequestsPanel';
import { getAuthHeaders } from '../../lib/firebase';

type SpotifyTab = 'overview' | 'insights' | 'alarm' | 'requests';

export function SpotifyView({
  uid,
  userEmail = '',
  userName = '',
  record,
  busy,
  error,
  notice,
  settingsOpen = false,
  onOpenSettings,
  onCloseSettings,
  onSync,
  onToggleRetain,
  onDisconnect,
  onReconnect,
}: {
  uid?: string;
  userEmail?: string;
  userName?: string;
  record: ConnectedAppRecord;
  busy: boolean;
  error: string;
  notice: string;
  settingsOpen?: boolean;
  onOpenSettings?: () => void;
  onCloseSettings?: () => void;
  onSync: () => Promise<boolean>;
  onToggleRetain?: (next: boolean) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onReconnect: () => Promise<void>;
}) {
  const [tab, setTab] = useState<SpotifyTab>(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('tab=requests')) {
      return 'requests';
    }
    return 'overview';
  });
  const [localDrawerOpen, setLocalDrawerOpen] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [accessStatus, setAccessStatus] = useState<SpotifyAccessStatusPayload | null>(null);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromHash = () => {
      if (window.location.hash.includes('tab=requests')) {
        setTab('requests');
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  useEffect(() => {
    let active = true;
    if (!uid) {
      setAccessLoading(false);
      setAccessStatus(null);
      return;
    }
    setAccessLoading(true);
    setAccessError('');
    void (async () => {
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/spotify/access-status', { headers });
        const data = (await resp.json()) as SpotifyAccessStatusPayload & { error?: string };
        if (!active) return;
        if (!resp.ok) throw new Error(data.error || 'Could not verify Spotify access.');
        setAccessStatus(data);
        if (data.isOwner) {
          const reqResp = await fetch('/api/spotify/access-requests', { headers });
          if (active && reqResp.ok) {
            const reqData = (await reqResp.json()) as {
              requests?: Array<{ status?: string }>;
            };
            const count = (reqData.requests || []).filter((r) => r.status === 'pending').length;
            setPendingRequestCount(count);
          }
        }
      } catch (err) {
        if (!active) return;
        setAccessError(err instanceof Error ? err.message : 'Unable to check Spotify access.');
      } finally {
        if (active) setAccessLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [uid]);

  const drawerOpen = onOpenSettings ? settingsOpen : localDrawerOpen;
  const openDrawer = () => {
    setConfirmDisconnect(false);
    if (onOpenSettings) onOpenSettings();
    else setLocalDrawerOpen(true);
  };
  const closeDrawer = () => {
    setConfirmDisconnect(false);
    if (onCloseSettings) onCloseSettings();
    else setLocalDrawerOpen(false);
  };

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const isConnected = record.status === 'connected';
  const summary = record.spotifySummary;
  const todayKey = getLocalDateKey(new Date());

  const { todayTop, earlierListens } = useMemo(
    () => groupSpotifyTracksByToday(summary?.recentTracks, todayKey),
    [summary?.recentTracks, todayKey],
  );
  const moodCue = useMemo(
    () => deriveListeningMoodCue(summary, todayKey),
    [summary, todayKey],
  );
  const plainScopes = useMemo(
    () => describeSpotifyScopes(record.scopes || []),
    [record.scopes],
  );

  const isApproved = Boolean(accessStatus?.approved);
  const isOwner = Boolean(accessStatus?.isOwner);

  const tabs: Array<{ id: SpotifyTab; label: string; badge?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'insights', label: 'Insights' },
    { id: 'alarm', label: 'Alarm' },
    ...(isOwner ? [{ id: 'requests' as SpotifyTab, label: 'Requests', badge: pendingRequestCount }] : []),
  ];

  const renderTrackRow = (t: {
    id: string;
    name: string;
    artist: string;
    count: number;
    imageUrl?: string;
    url: string;
  }, showCount: boolean) => (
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
      {showCount && t.count > 0 && (
        <span className="shrink-0 rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--accent-sage)] tabular-nums">
          {t.count}×
        </span>
      )}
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
  );

  return (
    <div className="relative space-y-6 pb-8 sm:pb-12">
      {/* Calm compact header matching TheBook theme with right-side 3-bar Menu button */}
      <ScrollReveal>
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <SpotifyIcon monochrome className="h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-serif font-medium tracking-tight text-[var(--text-primary)] leading-tight truncate">
                Spotify
              </h1>
              <p className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)] truncate">
                {isConnected
                  ? `${record.accountLabel || 'Connected'}${record.lastSyncAt ? ` · Synced ${formatRelativeSyncTime(record.lastSyncAt)}` : ''}`
                  : 'Disconnected'}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-tour="spotify-menu"
            onClick={openDrawer}
            aria-label="Open Spotify settings"
            aria-expanded={drawerOpen}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-paper)]"
          >
            <Menu className="h-4 w-4" />
          </button>
        </header>
      </ScrollReveal>

      {(error || record.errorMessage) && (
        <p role="alert" className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-3 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
          {error || record.errorMessage}
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-[var(--accent-sage)]/40 bg-[var(--accent-olive-soft)] px-4 py-2.5 text-xs text-[var(--accent-sage)]">
          {notice}
        </p>
      )}

      {/* Backend access-approval gate: never expose Spotify features to unapproved accounts */}
      {accessLoading ? (
        <section className="paper-card rounded-2xl p-10 flex items-center justify-center gap-2.5 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-sage)]" />
          Checking Spotify access...
        </section>
      ) : accessError ? (
        <section
          role="alert"
          className="paper-card rounded-2xl p-6 text-sm text-[#8f2d23] dark:text-[#f4b9b0]"
        >
          {accessError}
        </section>
      ) : !isApproved && accessStatus ? (
        <SpotifyAccessGate
          status={accessStatus}
          defaultName={userName}
          defaultEmail={userEmail}
          onSubmitted={(next) => setAccessStatus(next)}
        />
      ) : (
        <>
          {/* Clean underline navigation tabs directly under header */}
          <div
            data-tour="spotify-tabs"
            role="tablist"
            aria-label="Spotify sections"
            className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border-hairline)] pb-1"
          >
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`relative inline-flex min-h-[44px] items-center gap-2 px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="rounded-full bg-[var(--accent-olive-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-sage)] tabular-nums">
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="spotify-active-tab-line"
                      className="absolute inset-x-2 -bottom-1 h-0.5 rounded-full bg-[var(--accent-sage)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

      {/* Independent separated sections — no giant enclosing box */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-xl sm:text-2xl font-medium text-[var(--text-primary)]">
              Overview
            </h2>
            {isConnected && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onSync()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Syncing...' : 'Sync now'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Top Songs Played Today */}
            <section className="lg:col-span-7 paper-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
                  Top songs played today
                </h3>
                {todayTop.length > 0 && (
                  <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {todayTop.length} {todayTop.length === 1 ? 'track' : 'tracks'}
                  </span>
                )}
              </div>

              {todayTop.length > 0 ? (
                <div className="space-y-2.5">
                  {todayTop.slice(0, 8).map((t) => renderTrackRow(t, true))}
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 text-sm text-[var(--text-muted)]">
                    No tracks logged today yet—hit Sync after listening.
                  </p>
                  {earlierListens.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                        Earlier listens
                      </p>
                      <div className="space-y-2">
                        {earlierListens.map((t) => renderTrackRow(t, false))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Today's Listening Mood */}
            <section className="lg:col-span-5 paper-card rounded-2xl p-5 sm:p-6 space-y-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                Today&apos;s listening mood
              </p>
              <h3 className="font-serif text-2xl font-medium text-[var(--text-primary)] leading-snug">
                {moodCue.label}
              </h3>
              <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
                {moodCue.reason}
              </p>
              {summary?.partialAccessNote && (
                <p className="pt-2 border-t border-[var(--border-hairline)] text-[12px] text-[var(--text-muted)]">
                  {summary.partialAccessNote}
                </p>
              )}
            </section>
          </div>

          {/* Playlists */}
          <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-serif text-lg sm:text-xl font-medium text-[var(--text-primary)]">
                Playlists
              </h3>
              {summary?.playlists && summary.playlists.length > 0 && (
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  {summary.playlists.length} saved
                </span>
              )}
            </div>

            {summary?.playlists && summary.playlists.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {summary.playlists.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                        {p.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)] tabular-nums truncate">
                        {formatSpotifyPlaylistMeta(p)}
                      </p>
                    </div>
                    {p.url && (
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open playlist ${p.name}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--text-primary)]"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                No playlists synced yet. Open settings or click <strong>Sync now</strong> to load them.
              </p>
            )}
          </section>
        </div>
      )}

      {tab === 'insights' && (
        <div className="space-y-5">
          <h2 className="font-serif text-xl sm:text-2xl font-medium text-[var(--text-primary)]">
            Insights
          </h2>
          <SpotifyInsightsPanel summary={summary} />
        </div>
      )}

      {tab === 'alarm' && (
        <div className="space-y-5">
          <h2 className="font-serif text-xl sm:text-2xl font-medium text-[var(--text-primary)]">
            Alarm
          </h2>
          <SpotifyAlarmPanel uid={uid} isConnected={isConnected} />
        </div>
      )}

      {tab === 'requests' && isOwner && (
        <SpotifyOwnerRequestsPanel onPendingCountChange={setPendingRequestCount} />
      )}
        </>
      )}

      {/* Right-side Spotify Settings Drawer (mirrors CompanionView) */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close Spotify settings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={closeDrawer}
              className="fixed inset-0 z-40 bg-black/35"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Spotify settings"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-sm border-l border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <SpotifyIcon monochrome className="h-6 w-6 shrink-0" />
                  <h2 className="text-xl font-serif font-medium text-[var(--text-primary)]">
                    Spotify settings
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close drawer"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
                {/* Connection status & Sync */}
                <div className="space-y-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Connection
                  </p>
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 space-y-1">
                    <p className="text-[14px] font-medium text-[var(--text-primary)]">
                      {isConnected ? 'Connected' : 'Disconnected'}
                    </p>
                    <p className="text-[13px] text-[var(--text-secondary)]">
                      {record.accountLabel || 'Spotify account'}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      {record.lastSyncAt
                        ? `Last synced ${formatRelativeSyncTime(record.lastSyncAt)}`
                        : 'Not synced yet'}
                    </p>
                  </div>

                  {isConnected ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onSync()}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                      {busy ? 'Syncing...' : 'Sync now'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onReconnect()}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-50"
                    >
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Reconnect Spotify
                    </button>
                  )}
                </div>

                {/* Retain data toggle */}
                <div className="border-t border-[var(--border-hairline)] pt-5 space-y-2">
                  <label className="flex items-start justify-between gap-3 cursor-pointer">
                    <div className="space-y-0.5">
                      <p className="text-[14px] font-medium text-[var(--text-primary)]">
                        Keep summary data
                      </p>
                      <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                        Preserve your synced listening snapshot inside TheBook if you disconnect.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(record.retainDataOnDisconnect)}
                      disabled={busy || !onToggleRetain}
                      onChange={(e) => {
                        if (onToggleRetain) void onToggleRetain(e.target.checked);
                      }}
                      className="mt-1 h-4 w-4 rounded accent-[var(--accent-olive)] shrink-0"
                    />
                  </label>
                </div>

                {/* Granted permissions summary */}
                <div className="border-t border-[var(--border-hairline)] pt-5 space-y-2.5">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Granted permissions
                  </p>
                  <ul className="space-y-1.5 text-[13px] text-[var(--text-secondary)] list-disc pl-4">
                    {plainScopes.map((label) => (
                      <li key={label}>{label}</li>
                    ))}
                  </ul>
                </div>

                {/* Disconnect with confirmation */}
                <div className="border-t border-[var(--border-hairline)] pt-5 space-y-3">
                  {confirmDisconnect ? (
                    <div className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] p-3.5 space-y-3 dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88">
                      <p className="text-[13px] text-[#8f2d23] dark:text-[#f4b9b0]">
                        Disconnect Spotify from TheBook? You can reconnect anytime.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            closeDrawer();
                            void onDisconnect();
                          }}
                          className="min-h-[38px] flex-1 rounded-xl bg-[#b44b41] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                        >
                          Yes, disconnect
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnect(false)}
                          className="min-h-[38px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDisconnect(true)}
                      className="min-h-[42px] w-full rounded-xl border border-[#c97a70]/45 px-4 py-2 text-xs font-medium text-[#8f2d23] hover:bg-[#c45c52]/10 dark:border-[#e08b7e]/40 dark:text-[#f4b9b0] disabled:opacity-50"
                    >
                      Disconnect Spotify
                    </button>
                  )}
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
