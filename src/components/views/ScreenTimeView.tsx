import React, { useMemo, useState } from 'react';
import { Clock, Loader2, Plus, Trash2, X } from 'lucide-react';
import type { ConnectedAppRecord, ScreenTimeAppEntry, ScreenTimeLog } from '../../types';
import {
  computeWeeklyScreenTimeStats,
  detectScreenTimePlatform,
  formatMinutesCompact,
  normalizeScreenTimeApps,
} from '../../utils/integrations';
import { todayISO } from '../../utils/planner';
import { ScrollReveal } from '../MotionPrimitives';
import { ZenModePanel } from '../ZenModePanel';

export function ScreenTimeView({
  uid,
  record,
  screenTimeLogs,
  todayScreenTimeLog,
  browserSessionMinutes,
  onEnableScreenTime,
  onSaveScreenTimeLog,
  onDeleteScreenTimeLog,
}: {
  uid?: string;
  record: ConnectedAppRecord;
  screenTimeLogs: ScreenTimeLog[];
  todayScreenTimeLog: ScreenTimeLog | null;
  browserSessionMinutes: number;
  onEnableScreenTime: () => Promise<void>;
  onSaveScreenTimeLog: (
    date: string,
    totalMinutes: number,
    apps: ScreenTimeAppEntry[],
  ) => Promise<void>;
  onDeleteScreenTimeLog: (dateKey: string) => Promise<void>;
}) {
  const platformInfo = useMemo(() => detectScreenTimePlatform(), []);
  const weeklyStats = useMemo(() => computeWeeklyScreenTimeStats(screenTimeLogs), [screenTimeLogs]);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [totalMinutes, setTotalMinutes] = useState('');
  const [appName, setAppName] = useState('');
  const [appMinutes, setAppMinutes] = useState('');
  const [draftApps, setDraftApps] = useState<ScreenTimeAppEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const isTimerEnabled = record.status === 'connected';

  const handleAddApp = () => {
    const cleanName = appName.trim();
    const mins = Math.max(0, Math.min(1440, Math.round(Number(appMinutes) || 0)));
    if (!cleanName || mins <= 0) return;
    setDraftApps((prev) => normalizeScreenTimeApps([...prev, { appName: cleanName, minutes: mins, category: 'General' }]));
    setAppName('');
    setAppMinutes('');
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Math.max(0, Math.min(1440, Math.round(Number(totalMinutes) || 0)));
    if (!date) {
      setFormError('Pick a date.');
      return;
    }
    if (total === 0 && draftApps.length === 0) {
      setFormError('Enter total minutes or add an app.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const derivedTotal = total > 0 ? total : draftApps.reduce((acc, a) => acc + a.minutes, 0);
      await onSaveScreenTimeLog(date, Math.min(1440, derivedTotal), draftApps);
      setTotalMinutes('');
      setDraftApps([]);
      setLogModalOpen(false);
    } catch {
      setFormError('Could not save log right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 pb-6 sm:pb-12">
      <ScrollReveal>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[12px] uppercase tracking-[0.18em] text-[var(--accent-sage)] flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              <span>Balance &amp; focus</span>
            </p>
            <h1 className="mt-1 text-[28px] sm:text-4xl font-medium tracking-tight text-[var(--text-primary)] leading-[1.12]">
              Screen Time
            </h1>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
              Track your daily screen balance and protect deep focus with Zen Mode.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDate(todayISO());
              setFormError('');
              setLogModalOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add daily log
          </button>
        </div>
      </ScrollReveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Zen Mode focus session & weekly focus stats */}
        <ScrollReveal className="lg:col-span-7 paper-card rounded-2xl p-5 sm:p-6">
          <ZenModePanel uid={uid} />
        </ScrollReveal>

        {/* Right: Screen Time stats, tab timer, manual logs & honest platform note */}
        <ScrollReveal delay={0.06} className="lg:col-span-5 space-y-5">
          <section className="paper-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-medium text-[var(--text-primary)]">
                Daily usage
              </h2>
              <span className="rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-sage)]">
                {platformInfo.osWideSupported ? 'Available' : 'Limited · Manual'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  Today logged
                </p>
                <p className="mt-1 font-mono text-xl font-medium text-[var(--text-primary)] tabular-nums">
                  {todayScreenTimeLog ? formatMinutesCompact(todayScreenTimeLog.totalMinutes) : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  This tab
                </p>
                <p className="mt-1 font-mono text-xl font-medium text-[var(--text-primary)] tabular-nums">
                  {isTimerEnabled ? formatMinutesCompact(browserSessionMinutes) : 'Off'}
                </p>
              </div>
            </div>

            {!isTimerEnabled && (
              <button
                type="button"
                onClick={() => void onEnableScreenTime()}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
              >
                Enable browser tab timer
              </button>
            )}

            {weeklyStats.daysLogged > 0 && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5 space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  7-Day average ({weeklyStats.daysLogged} {weeklyStats.daysLogged === 1 ? 'day' : 'days'})
                </p>
                <p className="font-mono text-base font-medium text-[var(--text-primary)] tabular-nums">
                  {formatMinutesCompact(weeklyStats.averageMinutes)} / day
                </p>
              </div>
            )}

            {screenTimeLogs.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  Recent logs
                </p>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {screenTimeLogs.slice(0, 7).map((log) => (
                    <div key={log.id} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="font-mono text-[13px] text-[var(--text-secondary)] tabular-nums">
                        {log.date}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
                          {formatMinutesCompact(log.totalMinutes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void onDeleteScreenTimeLog(log.date)}
                          aria-label={`Delete log for ${log.date}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
              {platformInfo.limitationReason}
            </p>
          </section>
        </ScrollReveal>
      </div>

      {/* Add Daily Log Modal */}
      {logModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="st-page-log-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLogModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveLog}
            className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 id="st-page-log-title" className="font-serif text-xl font-medium text-[var(--text-primary)]">
                Add daily log
              </h3>
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="st-page-date" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Date
                </label>
                <input
                  id="st-page-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-[16px] sm:text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="st-page-total" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Total (minutes)
                </label>
                <input
                  id="st-page-total"
                  type="number"
                  min={0}
                  max={1440}
                  value={totalMinutes}
                  onChange={(e) => setTotalMinutes(e.target.value)}
                  placeholder="120"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-[16px] sm:text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">Apps (optional)</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder="App name"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-[16px] sm:text-xs text-[var(--text-primary)]"
                />
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={appMinutes}
                  onChange={(e) => setAppMinutes(e.target.value)}
                  placeholder="Min"
                  className="min-h-[44px] w-20 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-2.5 py-2 text-[16px] sm:text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleAddApp}
                  aria-label="Add app"
                  className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {draftApps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {draftApps.map((item, idx) => (
                    <span
                      key={`${item.appName}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-paper-soft)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                    >
                      {item.appName} · {formatMinutesCompact(item.minutes)}
                      <button
                        type="button"
                        onClick={() => setDraftApps((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[var(--text-muted)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {formError && <p className="text-xs text-[#c45c52] dark:text-[#e08b7e]">{formError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2 text-sm font-medium text-white dark:text-[#090909] disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save log
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
