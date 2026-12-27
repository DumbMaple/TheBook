import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ConnectedAppRecord,
  IntegrationConfigStatus,
  IntegrationProvider,
  ScreenTimeAppEntry,
  ScreenTimeLog,
} from '../types';
import {
  detectScreenTimePlatform,
  formatMinutesCompact,
  formatRelativeSyncTime,
  INTEGRATION_META,
} from '../utils/integrations';
import { todayISO } from '../utils/planner';
import { IntegrationBrandIcon } from './IntegrationIcons';
import { PAPER_EASE, ScrollReveal } from './MotionPrimitives';

const PROVIDERS: IntegrationProvider[] = ['spotify', 'strava', 'screentime'];

function getProviderBadge(
  provider: IntegrationProvider,
  status: ConnectedAppRecord['status'],
  osWideSupported: boolean,
) {
  // Never display a "Connected" status for Screen Time when device-level access is unavailable.
  if (provider === 'screentime' && !osWideSupported) {
    if (status === 'connected') {
      return {
        label: 'Limited',
        dotCls: 'bg-indigo-400',
        cls: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
      };
    }
    return {
      label: 'Not set up',
      dotCls: 'bg-[var(--text-muted)]/60',
      cls: 'bg-[var(--bg-paper-soft)] text-[var(--text-muted)]',
    };
  }

  if (status === 'connected') {
    return {
      label: 'Connected',
      dotCls: 'bg-emerald-500',
      cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (status === 'expired') {
    return {
      label: 'Reconnect',
      dotCls: 'bg-amber-500',
      cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    };
  }
  if (status === 'error') {
    return {
      label: 'Error',
      dotCls: 'bg-red-500',
      cls: 'bg-red-500/12 text-[#8f2d23] dark:text-[#f4b9b0]',
    };
  }
  return {
    label: 'Not connected',
    dotCls: 'bg-[var(--text-muted)]/60',
    cls: 'bg-[var(--bg-paper-soft)] text-[var(--text-muted)]',
  };
}

export interface ConnectedAppsControllerProps {
  records: Record<IntegrationProvider, ConnectedAppRecord>;
  screenTimeLogs: ScreenTimeLog[];
  todayScreenTimeLog: ScreenTimeLog | null;
  browserSessionMinutes: number;
  config: IntegrationConfigStatus;
  busyProvider: IntegrationProvider | null;
  notice: string;
  error: string;
  onConnectOAuth: (provider: 'spotify' | 'strava') => Promise<void>;
  onSyncProvider: (provider: 'spotify' | 'strava') => Promise<boolean>;
  onDisconnectProvider: (provider: IntegrationProvider, retainData?: boolean) => Promise<void>;
  onToggleRetain: (provider: IntegrationProvider, next: boolean) => Promise<void>;
  onEnableScreenTime: () => Promise<void>;
  onSaveScreenTimeLog: (date: string, totalMinutes: number, apps: ScreenTimeAppEntry[]) => Promise<void>;
  onDeleteScreenTimeLog: (date: string) => Promise<void>;
}

/** Minimal single-row info line inside the compact Manage modal. */
function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 text-sm">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className="text-right font-medium text-[var(--text-primary)]">{value}</span>
    </div>
  );
}

/** Separate small modal for adding a manual daily Screen Time log. */
function AddScreenTimeLogModal({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (date: string, totalMinutes: number, apps: ScreenTimeAppEntry[]) => Promise<void>;
}) {
  const [date, setDate] = useState(todayISO());
  const [totalMinutes, setTotalMinutes] = useState('');
  const [appName, setAppName] = useState('');
  const [appMinutes, setAppMinutes] = useState('');
  const [draftApps, setDraftApps] = useState<ScreenTimeAppEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setDate(todayISO());
    setTotalMinutes('');
    setAppName('');
    setAppMinutes('');
    setDraftApps([]);
    setFormError('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleAddApp = () => {
    const clean = appName.trim();
    const mins = Math.round(Number(appMinutes) || 0);
    if (!clean || mins <= 0) return;
    setDraftApps((prev) => [
      ...prev,
      { appName: clean, minutes: Math.min(1440, mins), category: 'General' },
    ]);
    setAppName('');
    setAppMinutes('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(totalMinutes));
    if (!totalMinutes.trim() || Number.isNaN(parsed) || parsed < 0 || parsed > 1440) {
      setFormError('Enter a valid total between 0 and 1440 minutes.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await onSave(date, parsed, draftApps);
      onClose();
    } catch {
      setFormError('Could not save your log. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#090b10]/55 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-log-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: PAPER_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="paper-card w-full max-w-sm rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3
                id="add-log-modal-title"
                className="text-xl font-medium text-[var(--text-primary)]"
              >
                Add daily log
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close add daily log"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="st-log-date"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Date
                  </label>
                  <input
                    id="st-log-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-sage)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="st-log-total"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Total (minutes)
                  </label>
                  <input
                    id="st-log-total"
                    type="number"
                    min={0}
                    max={1440}
                    placeholder="120"
                    value={totalMinutes}
                    onChange={(e) => setTotalMinutes(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Apps (optional)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="App name"
                    aria-label="App name"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={appMinutes}
                    onChange={(e) => setAppMinutes(e.target.value)}
                    placeholder="Min"
                    aria-label="App minutes"
                    className="w-16 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddApp}
                    aria-label="Add app entry"
                    className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {draftApps.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {draftApps.map((item, idx) => (
                      <span
                        key={`${item.appName}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-paper-soft)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                      >
                        {item.appName} · {formatMinutesCompact(item.minutes)}
                        <button
                          type="button"
                          onClick={() => setDraftApps((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove ${item.appName}`}
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {formError && (
                <p role="alert" className="text-xs text-[#8f2d23] dark:text-[#f4b9b0]">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {saving ? 'Saving...' : 'Save log'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Clean Settings → Connections section with minimal horizontal rows and Manage modal. */
export function ConnectionsSettingsSection(props: ConnectedAppsControllerProps) {
  const {
    records,
    screenTimeLogs,
    todayScreenTimeLog,
    browserSessionMinutes,
    busyProvider,
    notice,
    error,
    onConnectOAuth,
    onSyncProvider,
    onDisconnectProvider,
    onEnableScreenTime,
    onSaveScreenTimeLog,
    onDeleteScreenTimeLog,
  } = props;

  const [managingProvider, setManagingProvider] = useState<IntegrationProvider | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);

  const platformInfo = useMemo(() => detectScreenTimePlatform(), []);

  useEffect(() => {
    if (!managingProvider || logModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setManagingProvider(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [managingProvider, logModalOpen]);

  const activeRecord = managingProvider ? records[managingProvider] : null;
  const activeMeta = managingProvider ? INTEGRATION_META[managingProvider] : null;
  const activeBadge =
    managingProvider && activeRecord
      ? getProviderBadge(managingProvider, activeRecord.status, platformInfo.osWideSupported)
      : null;

  const handleDisconnect = async (provider: IntegrationProvider) => {
    await onDisconnectProvider(provider);
    setManagingProvider(null);
  };

  return (
    <>
      <ScrollReveal
        id="connections-settings"
        delay={0.12}
        className="paper-card rounded-2xl p-6 sm:p-7 space-y-5 scroll-mt-20"
      >
        <div>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">Connections</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Manage your linked apps.
          </p>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--accent-olive-soft)] px-3.5 py-2 text-xs text-[var(--accent-sage)]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl bg-[#fdf0ee] px-3.5 py-2 text-xs text-[#8f2d23] dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="divide-y divide-[var(--border-hairline)]">
          {PROVIDERS.map((provider) => {
            const meta = INTEGRATION_META[provider];
            const rec = records[provider];
            const badge = getProviderBadge(provider, rec.status, platformInfo.osWideSupported);
            const isBusy = busyProvider === provider;
            const isOAuth = provider === 'spotify' || provider === 'strava';
            const showManage =
              rec.status === 'connected' ||
              rec.status === 'expired' ||
              rec.status === 'error';

            return (
              <div
                key={provider}
                className="flex min-h-[76px] items-center justify-between gap-3 sm:gap-4 py-4 first:pt-1 last:pb-1 transition-colors"
              >
                <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                  <IntegrationBrandIcon provider={provider} className="h-9 w-9 shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="font-sans text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        {meta.name}
                      </h3>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap ${badge.cls}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${badge.dotCls}`} aria-hidden="true" />
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {meta.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="shrink-0">
                  {showManage ? (
                    <button
                      type="button"
                      onClick={() => setManagingProvider(provider)}
                      className="min-w-[92px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-all hover:bg-[var(--bg-paper-soft)] active:scale-[0.98]"
                    >
                      Manage
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        isOAuth ? void onConnectOAuth(provider) : void onEnableScreenTime()
                      }
                      className="inline-flex min-w-[92px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                    >
                      {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {isBusy ? 'Connecting' : 'Connect'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </ScrollReveal>

      {/* Compact Manage Modal */}
      <AnimatePresence>
        {managingProvider && activeRecord && activeMeta && activeBadge && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setManagingProvider(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b10]/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="manage-app-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2, ease: PAPER_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="paper-card w-full max-w-md rounded-2xl p-6 space-y-5"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IntegrationBrandIcon provider={managingProvider} className="h-10 w-10 shrink-0" />
                  <div className="min-w-0">
                    <h3
                      id="manage-app-modal-title"
                      className="truncate text-xl font-medium text-[var(--text-primary)]"
                    >
                      {activeMeta.name}
                    </h3>
                    <span
                      className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${activeBadge.cls}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${activeBadge.dotCls}`} aria-hidden="true" />
                      {activeBadge.label}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setManagingProvider(null)}
                  aria-label={`Close ${activeMeta.name} settings`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {activeRecord.errorMessage && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#fdf0ee] px-3.5 py-2 text-xs text-[#8f2d23] dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]"
                >
                  {activeRecord.errorMessage}
                </p>
              )}

              {/* Spotify Details */}
              {managingProvider === 'spotify' && (
                <div className="divide-y divide-[var(--border-hairline)]">
                  <DetailRow
                    label="Connection"
                    value={
                      activeRecord.status === 'connected'
                        ? activeRecord.accountLabel || 'Connected'
                        : activeRecord.status === 'expired'
                          ? 'Needs reconnect'
                          : 'Disconnected'
                    }
                  />
                  <DetailRow
                    label="Recently played"
                    value={
                      activeRecord.spotifySummary?.recentTracks.length
                        ? `Available (${activeRecord.spotifySummary.recentTracks.length})`
                        : activeRecord.status === 'connected'
                          ? 'Not synced yet'
                          : 'Unavailable'
                    }
                  />
                  <DetailRow
                    label="Last updated"
                    value={
                      activeRecord.lastSyncAt
                        ? formatRelativeSyncTime(activeRecord.lastSyncAt)
                        : 'Not yet'
                    }
                  />
                </div>
              )}

              {/* Strava Details */}
              {managingProvider === 'strava' && (
                <div className="divide-y divide-[var(--border-hairline)]">
                  <DetailRow
                    label="Connection"
                    value={
                      activeRecord.status === 'connected'
                        ? activeRecord.accountLabel || 'Connected'
                        : activeRecord.status === 'expired'
                          ? 'Needs reconnect'
                          : 'Disconnected'
                    }
                  />
                  <DetailRow
                    label="Recent activities"
                    value={
                      activeRecord.stravaSummary?.recentActivities.length
                        ? `Available (${activeRecord.stravaSummary.recentActivities.length})`
                        : activeRecord.status === 'connected'
                          ? 'Not synced yet'
                          : 'Unavailable'
                    }
                  />
                  <DetailRow
                    label="Last updated"
                    value={
                      activeRecord.lastSyncAt
                        ? formatRelativeSyncTime(activeRecord.lastSyncAt)
                        : 'Not yet'
                    }
                  />
                </div>
              )}

              {/* Screen Time Details */}
              {managingProvider === 'screentime' && (
                <div className="space-y-4">
                  <div className="divide-y divide-[var(--border-hairline)]">
                    <DetailRow
                      label="Today's recorded usage"
                      value={
                        todayScreenTimeLog
                          ? formatMinutesCompact(todayScreenTimeLog.totalMinutes)
                          : 'None yet'
                      }
                    />
                    <DetailRow
                      label="Browser activity"
                      value={
                        activeRecord.status === 'connected'
                          ? `${formatMinutesCompact(browserSessionMinutes)} today`
                          : 'Off'
                      }
                    />
                    <DetailRow label="Manual tracking" value="Available" />
                    <DetailRow
                      label="Device-level access"
                      value={
                        platformInfo.osWideSupported
                          ? 'Available'
                          : 'Unavailable on web'
                      }
                    />
                  </div>

                  {screenTimeLogs.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                        Recent logs
                      </p>
                      <div className="divide-y divide-[var(--border-hairline)]">
                        {screenTimeLogs.slice(0, 3).map((log) => (
                          <div
                            key={log.id}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <span className="text-[var(--text-secondary)] tabular-nums">
                              {log.date}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[var(--text-primary)] tabular-nums">
                                {formatMinutesCompact(log.totalMinutes)}
                              </span>
                              <button
                                type="button"
                                onClick={() => void onDeleteScreenTimeLog(log.date)}
                                aria-label={`Delete log for ${log.date}`}
                                className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:text-[#8f2d23] dark:hover:text-[#f4b9b0]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setLogModalOpen(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2.5 text-xs font-medium text-white dark:text-[#090909] transition-opacity hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add daily log
                  </button>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
                {managingProvider === 'spotify' || managingProvider === 'strava' ? (
                  activeRecord.status === 'connected' ? (
                    <button
                      type="button"
                      disabled={busyProvider === managingProvider}
                      onClick={() => void onSyncProvider(managingProvider)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${busyProvider === managingProvider ? 'animate-spin' : ''}`}
                      />
                      {busyProvider === managingProvider ? 'Updating...' : 'Refresh'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyProvider === managingProvider}
                      onClick={() => void onConnectOAuth(managingProvider)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {busyProvider === managingProvider && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      Reconnect
                    </button>
                  )
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  disabled={busyProvider === managingProvider}
                  onClick={() => void handleDisconnect(managingProvider)}
                  className="rounded-xl px-3.5 py-2 text-xs font-medium text-[#8f2d23] dark:text-[#f4b9b0] transition-colors hover:bg-red-500/10 disabled:opacity-50"
                >
                  {managingProvider === 'screentime' ? 'Disconnect' : 'Disconnect account'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Separate small modal for adding a daily Screen Time log */}
      <AddScreenTimeLogModal
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        onSave={onSaveScreenTimeLog}
      />
    </>
  );
}

const REMINDER_DISMISS_KEY = 'the_book_connect_reminder_dismissed_v1';

/** Occasional, dismissible reminder strip on Home linking straight to Settings → Connections. */
export function HomeConnectedAppsReminder({
  records,
  onOpenConnections,
}: {
  records: Record<IntegrationProvider, ConnectedAppRecord>;
  onOpenConnections: () => void;
}) {
  const unconnected = useMemo(
    () => PROVIDERS.filter((p) => records[p].status !== 'connected'),
    [records],
  );
  const [dismissedToday, setDismissedToday] = useState<boolean>(() => {
    try {
      return localStorage.getItem(REMINDER_DISMISS_KEY) === todayISO();
    } catch {
      return false;
    }
  });

  if (unconnected.length === 0 || dismissedToday) return null;

  const names = unconnected.map((p) => INTEGRATION_META[p].name);
  const labelText =
    names.length === 3
      ? 'Spotify, Strava, or Screen Time'
      : names.length === 2
        ? `${names[0]} or ${names[1]}`
        : names[0];

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      localStorage.setItem(REMINDER_DISMISS_KEY, todayISO());
    } catch {
      // Ignore storage errors gracefully
    }
    setDismissedToday(true);
  };

  return (
    <ScrollReveal delay={0.14} y={14}>
      <div className="paper-card rounded-2xl px-4 py-3 sm:px-5 flex items-center justify-between gap-3 transition-colors hover:border-[var(--border-strong)]">
        <button
          type="button"
          onClick={onOpenConnections}
          className="flex flex-1 items-center gap-3 text-left min-w-0 group"
        >
          <div className="flex items-center -space-x-1.5 shrink-0">
            {unconnected.map((provider) => (
              <span
                key={provider}
                className="rounded-full ring-2 ring-[var(--bg-paper-solid)]"
              >
                <IntegrationBrandIcon provider={provider} className="h-6 w-6" />
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">
              Connect {labelText}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              Tap to open Settings → Connections
            </p>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-[var(--accent-sage)] group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
            Connect
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss reminder for today"
          title="Remind me another day"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </ScrollReveal>
  );
}

/** Left-sidebar section showing connected apps with quick link to Settings → Connections. */
export function SidebarConnectedApps({
  records,
  collapsed,
  onOpenConnections,
}: {
  records: Record<IntegrationProvider, ConnectedAppRecord>;
  collapsed: boolean;
  onOpenConnections: () => void;
}) {
  const connectedList = useMemo(
    () => PROVIDERS.filter((p) => records[p].status === 'connected'),
    [records],
  );

  if (collapsed) {
    return (
      <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenConnections}
          title={
            connectedList.length > 0
              ? `Connected: ${connectedList.map((p) => INTEGRATION_META[p].name).join(', ')}`
              : 'Connected Apps — tap to connect'
          }
          aria-label="Open Connected Apps in Settings"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
        >
          {connectedList.length > 0 ? (
            <span className="relative flex items-center justify-center">
              <Link2 className="h-4 w-4" />
              <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-emerald-500" />
            </span>
          ) : (
            <Link2 className="h-4 w-4" />
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] px-1 space-y-2">
      <button
        type="button"
        onClick={onOpenConnections}
        className="w-full flex items-center justify-between px-2.5 text-left group"
      >
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors">
          Connected Apps
        </span>
        <span className="font-mono text-[10px] text-[var(--accent-sage)] opacity-80 group-hover:opacity-100">
          {connectedList.length > 0 ? `${connectedList.length}/3` : '→'}
        </span>
      </button>

      {connectedList.length > 0 ? (
        <ul className="space-y-1">
          {connectedList.map((provider) => {
            const meta = INTEGRATION_META[provider];
            const dotCls =
              provider === 'screentime' ? 'bg-indigo-400' : 'bg-emerald-500';
            return (
              <li key={provider}>
                <button
                  type="button"
                  onClick={onOpenConnections}
                  className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <IntegrationBrandIcon provider={provider} className="h-4 w-4 shrink-0" />
                  <span className="truncate flex-1">{meta.name}</span>
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotCls}`} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <button
          type="button"
          onClick={onOpenConnections}
          className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Link2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">None connected yet</span>
        </button>
      )}
    </div>
  );
}
