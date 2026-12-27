import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Loader2, Moon, Sparkles, Sun } from 'lucide-react';
import type {
  CompanionVibe,
  ConnectedAppRecord,
  IntegrationConfigStatus,
  IntegrationProvider,
  PrimaryPurpose,
  RoutinePreference,
} from '../../types';
import type { OnboardingPayload } from '../../hooks/useBookStore';
import { StarryBackground } from '../StarryBackground';
import { LeafSprigDoodle, MoonStarsDoodle, TBLogo, WashiTape } from '../Doodles';
import { ScrollTimePicker } from '../ScrollTimePicker';
import { IntegrationBrandIcon } from '../IntegrationIcons';

const INTEGRATIONS_ONBOARDING_KEY = 'the_book_integrations_onboarding_done_v1';

const PURPOSES: PrimaryPurpose[] = [
  'Daily planning',
  'Private journaling',
  'Habit building',
  'Mood tracking',
  'Calm focus',
];

const ROUTINES: Array<{ value: RoutinePreference; hint: string }> = [
  { value: 'Early bird', hint: 'Mornings are my clearest hours' },
  { value: 'Steady daytime', hint: 'Balanced 9-to-6 rhythm' },
  { value: 'Night owl', hint: 'I think best late at night' },
  { value: 'Flexible flow', hint: 'Every day looks a little different' },
];

const VIBES: Array<{ value: CompanionVibe; title: string; hint: string }> = [
  { value: 'gentle', title: 'Warm & gentle', hint: 'Encouraging, soft, subtly Gen Z bestie energy' },
  { value: 'coach', title: 'Focused coach', hint: 'Crisp, practical nudges to get locked in' },
  { value: 'calm', title: 'Quiet thinker', hint: 'Grounding, reflective, low-pressure check-ins' },
];

export interface OnboardingIntegrationsProps {
  records: Record<IntegrationProvider, ConnectedAppRecord>;
  config: IntegrationConfigStatus;
  busyProvider: IntegrationProvider | null;
  error: string;
  notice: string;
  onConnectOAuth: (provider: 'spotify' | 'strava') => Promise<void>;
  onEnableScreenTime: () => Promise<void>;
}

function markIntegrationsOnboardingDone(): void {
  try {
    localStorage.setItem(INTEGRATIONS_ONBOARDING_KEY, '1');
  } catch {
    // Ignore storage errors gracefully
  }
}

export function OnboardingScreen({
  initialName,
  theme,
  onToggleTheme,
  onComplete,
  integrations,
}: {
  initialName: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onComplete: (data: OnboardingPayload) => Promise<void>;
  integrations?: OnboardingIntegrationsProps;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(initialName || '');
  const [primaryPurpose, setPrimaryPurpose] = useState<string>('Daily planning');
  const [routinePreference, setRoutinePreference] = useState<string>('Steady daytime');
  const [morningCheckInTime, setMorningCheckInTime] = useState('09:00');
  const [eveningCheckInTime, setEveningCheckInTime] = useState('21:00');
  const [companionVibe, setCompanionVibe] = useState<CompanionVibe>('gentle');
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [screenTimeHint, setScreenTimeHint] = useState('');

  const handleStep1Next = () => {
    if (!displayName.trim()) {
      setErr('Tell us what name you would like on your greeting.');
      return;
    }
    setErr('');
    setStep(2);
  };

  const handleStep2Next = () => {
    setErr('');
    setStep(3);
  };

  const finishOnboarding = async () => {
    if (!displayName.trim()) {
      setStep(1);
      setErr('Please enter your display name.');
      return;
    }
    markIntegrationsOnboardingDone();
    setSaving(true);
    try {
      await onComplete({
        displayName: displayName.trim(),
        primaryPurpose,
        routinePreference,
        morningCheckInTime,
        eveningCheckInTime,
        companionVibe,
        remindersEnabled,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      handleStep1Next();
      return;
    }
    if (step === 2) {
      handleStep2Next();
      return;
    }
    void finishOnboarding();
  };

  const spotifyRecord = integrations?.records.spotify;
  const stravaRecord = integrations?.records.strava;
  const screenTimeRecord = integrations?.records.screentime;
  const spotifyConfigured = Boolean(integrations?.config.spotifyConfigured);
  const stravaConfigured = Boolean(integrations?.config.stravaConfigured);
  const screenTimeActive = screenTimeRecord?.status === 'connected' || Boolean(screenTimeRecord?.lastSyncAt);

  return (
    <div className="min-h-screen w-full text-[var(--text-primary)] relative overflow-hidden flex items-center justify-center px-4 sm:px-5 py-8 sm:py-10">
      <StarryBackground />
      <MoonStarsDoodle className="pointer-events-none fixed top-20 right-12 h-14 w-14 text-[var(--accent-sage)]/55 hidden sm:block z-10" />
      <LeafSprigDoodle className="pointer-events-none fixed bottom-8 left-8 h-12 w-12 text-[var(--accent-sage)]/45 hidden md:block z-10 animate-doodle-sway" />

      <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to black dark theme'}
          className="paper-card flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="relative z-10 w-full max-w-xl">
        <div className="mb-5 sm:mb-6 flex items-center justify-between">
          <div className="inline-flex items-center gap-2.5">
            <TBLogo className="h-9 w-9 text-[var(--text-primary)]" />
            <span className="font-serif text-xl italic font-medium text-[var(--text-primary)]">
              The Book
            </span>
          </div>
          <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
            Step {step} of 3
          </span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="paper-card relative rounded-3xl p-5 sm:p-9 space-y-6"
        >
          <WashiTape variant="cream" rotate={-1.5} className="absolute -top-2 left-1/2 -translate-x-1/2" />

          <motion.div
            key={step}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="space-y-6"
          >
            {step === 1 && (
              <>
                <div>
                  <h1 className="font-serif text-[28px] sm:text-4xl font-medium text-[var(--text-primary)] leading-[1.12]">
                    Make yourself at home
                  </h1>
                  <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                    A quick setup so your greetings, routine, and companion match your pace.
                  </p>
                </div>

                {err && (
                  <p className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-2.5 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
                    {err}
                  </p>
                )}

                <div>
                  <label htmlFor="onboard-name" className="block text-[13px] font-medium text-[var(--text-secondary)]">
                    Display name
                  </label>
                  <input
                    id="onboard-name"
                    type="text"
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Maya"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
                  />
                </div>

                <div>
                  <p className="text-[13px] font-medium text-[var(--text-secondary)] mb-2.5">
                    What brings you here most?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {PURPOSES.map((p) => {
                      const active = primaryPurpose === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPrimaryPurpose(p)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[13px] sm:text-xs font-medium transition-colors ${
                            active
                              ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-[13px] font-medium text-[var(--text-secondary)] mb-2.5">
                    Your daily rhythm
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {ROUTINES.map((r) => {
                      const active = routinePreference === r.value;
                      return (
                        <button
                          key={r.value}
                          type="button"
                          onClick={() => setRoutinePreference(r.value)}
                          className={`min-h-[54px] rounded-xl border px-3.5 py-3 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <p className="text-[14px] sm:text-xs font-semibold text-[var(--text-primary)]">{r.value}</p>
                          <p className="mt-0.5 text-[12px] sm:text-[11px] text-[var(--text-muted)]">{r.hint}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleStep1Next}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-6 py-3 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90"
                  >
                    Next step
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <h1 className="font-serif text-[28px] sm:text-3xl font-medium text-[var(--text-primary)] leading-[1.12]">
                    Reminders &amp; companion vibe
                  </h1>
                  <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
                    Pick when you like gentle check-ins and how Milo should talk to you. You can change these anytime in Settings.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="onboard-morning" className="block text-[13px] font-medium text-[var(--text-secondary)]">
                      Morning check-in
                    </label>
                    <ScrollTimePicker
                      id="onboard-morning"
                      value={morningCheckInTime}
                      onChange={setMorningCheckInTime}
                      ariaLabel="Morning check-in time"
                      className="mt-1.5"
                    />
                  </div>
                  <div>
                    <label htmlFor="onboard-evening" className="block text-[13px] font-medium text-[var(--text-secondary)]">
                      Evening reflection
                    </label>
                    <ScrollTimePicker
                      id="onboard-evening"
                      value={eveningCheckInTime}
                      onChange={setEveningCheckInTime}
                      ariaLabel="Evening reflection time"
                      className="mt-1.5"
                    />
                  </div>
                </div>

                <label className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remindersEnabled}
                    onChange={(e) => setRemindersEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-olive)]"
                  />
                  <span className="text-[13px] sm:text-xs text-[var(--text-secondary)]">
                    Enable gentle in-app reminders at these check-in times
                  </span>
                </label>

                <div>
                  <p className="text-[13px] font-medium text-[var(--text-secondary)] mb-2.5 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent-sage)]" />
                    How should Milo communicate?
                  </p>
                  <div className="space-y-2.5">
                    {VIBES.map((v) => {
                      const active = companionVibe === v.value;
                      return (
                        <button
                          key={v.value}
                          type="button"
                          onClick={() => setCompanionVibe(v.value)}
                          className={`min-h-[54px] w-full rounded-xl border px-4 py-3 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <p className="text-[14px] sm:text-xs font-semibold text-[var(--text-primary)]">{v.title}</p>
                          <p className="mt-0.5 text-[12px] sm:text-[11px] text-[var(--text-muted)]">{v.hint}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-[13px] sm:text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleStep2Next}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-6 py-3 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90"
                  >
                    Next step
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <h1 className="font-serif text-[28px] sm:text-3xl font-medium text-[var(--text-primary)] leading-[1.12]">
                    Connect your world
                  </h1>
                  <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
                    Optional — link apps so Milo can personalize check-ins with real context. You can always skip and set these up later in Settings.
                  </p>
                </div>

                {integrations?.error && (
                  <p className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-2.5 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
                    {integrations.error}
                  </p>
                )}
                {(integrations?.notice || screenTimeHint) && (
                  <p className="rounded-xl border border-[var(--accent-sage)]/40 bg-[var(--accent-olive-soft)] px-4 py-2.5 text-xs text-[var(--accent-sage)]">
                    {screenTimeHint || integrations?.notice}
                  </p>
                )}

                <div className="space-y-3">
                  {/* Spotify */}
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <IntegrationBrandIcon provider="spotify" className="h-8 w-8 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[var(--text-primary)]">Spotify</p>
                        <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                          Suggests focus playlists from your real library.
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                          {spotifyRecord?.status === 'connected'
                            ? `Connected${spotifyRecord.accountLabel ? ` · ${spotifyRecord.accountLabel}` : ''}`
                            : spotifyConfigured
                              ? 'Ready to connect'
                              : 'Setup required (OAuth keys not configured on server)'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={
                        !integrations ||
                        integrations.busyProvider === 'spotify' ||
                        spotifyRecord?.status === 'connected' ||
                        !spotifyConfigured
                      }
                      onClick={() => void integrations?.onConnectOAuth('spotify')}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-olive-soft)] disabled:opacity-55 whitespace-nowrap"
                    >
                      {integrations?.busyProvider === 'spotify' && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {spotifyRecord?.status === 'connected'
                        ? 'Connected'
                        : spotifyConfigured
                          ? 'Connect Spotify'
                          : 'Setup required'}
                    </button>
                  </div>

                  {/* Strava */}
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <IntegrationBrandIcon provider="strava" className="h-8 w-8 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[var(--text-primary)]">Strava</p>
                        <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                          Brings recent walks &amp; workouts into weekly planning.
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                          {stravaRecord?.status === 'connected'
                            ? `Connected${stravaRecord.accountLabel ? ` · ${stravaRecord.accountLabel}` : ''}`
                            : stravaConfigured
                              ? 'Ready to connect'
                              : 'Setup required (OAuth keys not configured on server)'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={
                        !integrations ||
                        integrations.busyProvider === 'strava' ||
                        stravaRecord?.status === 'connected' ||
                        !stravaConfigured
                      }
                      onClick={() => void integrations?.onConnectOAuth('strava')}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-olive-soft)] disabled:opacity-55 whitespace-nowrap"
                    >
                      {integrations?.busyProvider === 'strava' && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {stravaRecord?.status === 'connected'
                        ? 'Connected'
                        : stravaConfigured
                          ? 'Connect Strava'
                          : 'Setup required'}
                    </button>
                  </div>

                  {/* Screen Time — honest web limitation */}
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <IntegrationBrandIcon provider="screentime" className="h-8 w-8 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[var(--text-primary)]">Screen Time</p>
                        <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                          Browsers only measure active tab time &amp; manual daily logs. OS-wide tracking requires future native Android/iOS companion apps.
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                          {screenTimeActive ? 'Manual / tab timer enabled' : 'Limited · Manual'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!integrations || screenTimeActive}
                      onClick={() => {
                        void integrations?.onEnableScreenTime().then(() => {
                          setScreenTimeHint('Tab timer enabled. Add daily logs anytime under Settings → Connections.');
                        });
                      }}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-olive-soft)] disabled:opacity-55 whitespace-nowrap"
                    >
                      {screenTimeActive ? 'Enabled (Limited)' : 'Enable tab timer'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-[13px] sm:text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>

                  <div className="flex items-center gap-2.5 justify-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void finishOnboarding()}
                      className="inline-flex min-h-[46px] flex-1 sm:flex-initial items-center justify-center rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] disabled:opacity-60 whitespace-nowrap"
                    >
                      Skip for now
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[46px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-6 py-3 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
                    >
                      {saving ? 'Saving...' : 'Finish'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        </form>
      </div>
    </div>
  );
}
