import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Loader2, Moon, Sun } from 'lucide-react';
import type {
  ConnectedAppRecord,
  IntegrationConfigStatus,
  IntegrationProvider,
} from '../../types';
import type { OnboardingPayload } from '../../hooks/useBookStore';
import { StarryBackground } from '../StarryBackground';
import { LeafSprigDoodle, MoonStarsDoodle, TBLogo, WashiTape } from '../Doodles';
import { IntegrationBrandIcon } from '../IntegrationIcons';

const INTEGRATIONS_ONBOARDING_KEY = 'the_book_integrations_onboarding_done_v1';

const EXPERIENCE_LEVELS = [
  { value: 'Brand new to this', hint: 'First time keeping a calm digital planner' },
  { value: 'Tried a few', hint: 'Tested some apps, still finding my flow' },
  { value: 'Use them regularly', hint: 'Already love organizing tasks or journaling' },
];

const PURPOSES = [
  'Daily planning',
  'Private journaling',
  'Habit building',
  'Mood tracking',
  'Calm focus',
  'Less screen time',
];

const ROUTINES = ['Early bird', 'Daytime', 'Night owl', 'Changes daily'];

const CHECK_IN_STYLES = [
  'Soft & encouraging',
  'Playful & light',
  'Short & practical',
  'Calm & quiet',
];

const LANGUAGES = ['English', 'Hinglish', 'Mix of both'];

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
  companionName = 'Milo',
  onToggleTheme,
  onComplete,
  integrations,
}: {
  initialName: string;
  theme: 'light' | 'dark';
  companionName?: string;
  onToggleTheme: () => void;
  onComplete: (data: OnboardingPayload) => Promise<void>;
  integrations?: OnboardingIntegrationsProps;
}) {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [displayName, setDisplayName] = useState(initialName || '');
  const [experienceLevel, setExperienceLevel] = useState('Tried a few');
  const [primaryPurposes, setPrimaryPurposes] = useState<string[]>(['Daily planning']);
  const [routinePreference, setRoutinePreference] = useState('Daytime');
  const [checkInStyle, setCheckInStyle] = useState('Soft & encouraging');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [screenTimeHint, setScreenTimeHint] = useState('');

  const TOTAL_STEPS = 5;

  const goTo = (next: number) => {
    setDirection(next >= step ? 1 : -1);
    setErr('');
    setStep(next);
  };

  const togglePurpose = (p: string) => {
    setPrimaryPurposes((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p],
    );
  };

  const handleNext = () => {
    if (step === 1 && !displayName.trim()) {
      setErr('Tell us what name you would like on your greeting.');
      return;
    }
    if (step === 3 && primaryPurposes.length === 0) {
      setErr('Pick at least one thing you want to use TheBook for.');
      return;
    }
    if (step < TOTAL_STEPS) {
      goTo(step + 1);
    } else {
      void finishOnboarding();
    }
  };

  const finishOnboarding = async () => {
    if (!displayName.trim()) {
      goTo(1);
      setErr('Please enter your display name.');
      return;
    }
    markIntegrationsOnboardingDone();
    setSaving(true);
    try {
      await onComplete({
        displayName: displayName.trim(),
        experienceLevel,
        primaryPurpose: primaryPurposes[0] || 'Daily planning',
        primaryPurposes: primaryPurposes.length ? primaryPurposes : ['Daily planning'],
        routinePreference,
        checkInStyle,
        preferredLanguage,
        morningCheckInTime: '09:00',
        eveningCheckInTime: '21:00',
        remindersEnabled: false,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleNext();
  };

  const spotifyRecord = integrations?.records.spotify;
  const stravaRecord = integrations?.records.strava;
  const screenTimeRecord = integrations?.records.screentime;
  const spotifyConfigured = Boolean(integrations?.config.spotifyConfigured);
  const stravaConfigured = Boolean(integrations?.config.stravaConfigured);
  const screenTimeActive =
    screenTimeRecord?.status === 'connected' || Boolean(screenTimeRecord?.lastSyncAt);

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
        <div className="mb-5 flex items-center justify-between">
          <div className="inline-flex items-center gap-2.5">
            <TBLogo className="h-9 w-9 text-[var(--text-primary)]" />
            <span className="font-serif text-xl italic font-medium text-[var(--text-primary)]">
              The Book
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5" aria-label={`Step ${step} of ${TOTAL_STEPS}`}>
              {Array.from({ length: TOTAL_STEPS }, (_, idx) => {
                const n = idx + 1;
                return (
                  <span
                    key={n}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      n === step
                        ? 'w-5 bg-[var(--accent-sage)]'
                        : n < step
                          ? 'w-1.5 bg-[var(--accent-sage)]/55'
                          : 'w-1.5 bg-[var(--border-strong)]'
                    }`}
                  />
                );
              })}
            </div>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)] tabular-nums">
              {step}/{TOTAL_STEPS}
            </span>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="paper-card relative rounded-3xl p-5 sm:p-9 space-y-6 overflow-hidden"
        >
          <WashiTape variant="cream" rotate={-1.5} className="absolute -top-2 left-1/2 -translate-x-1/2" />

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              initial={{ opacity: 0, x: direction > 0 ? 28 : -28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction > 0 ? -24 : 24 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5 min-h-[250px] flex flex-col justify-center"
            >
              {err && (
                <p className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-2.5 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
                  {err}
                </p>
              )}

              {/* Slide 1: Welcome & Name */}
              {step === 1 && (
                <>
                  <div className="space-y-1.5">
                    <h1 className="font-serif text-[28px] sm:text-4xl font-medium text-[var(--text-primary)] leading-[1.12]">
                      Make yourself at home
                    </h1>
                    <p className="text-[14px] text-[var(--text-secondary)]">
                      Let&apos;s set up your quiet little corner in under a minute.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="onboard-name" className="block text-[13px] font-medium text-[var(--text-secondary)]">
                      What should we call you?
                    </label>
                    <input
                      id="onboard-name"
                      type="text"
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g., Maya"
                      className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Dark mode is on by default — switch anytime.
                    </span>
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] shrink-0"
                    >
                      {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                      {theme === 'dark' ? 'Light' : 'Dark'}
                    </button>
                  </div>
                </>
              )}

              {/* Slide 2: Experience */}
              {step === 2 && (
                <>
                  <div className="space-y-1.5">
                    <h2 className="font-serif text-[26px] sm:text-3xl font-medium text-[var(--text-primary)] leading-tight">
                      Quick check-in
                    </h2>
                    <p className="text-[14px] text-[var(--text-secondary)]">
                      Have you ever used a planner, to-do app, or diary before?
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {EXPERIENCE_LEVELS.map((opt) => {
                      const active = experienceLevel === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setExperienceLevel(opt.value)}
                          className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div>
                            <p className="text-[14px] font-medium text-[var(--text-primary)]">{opt.value}</p>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{opt.hint}</p>
                          </div>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              active
                                ? 'border-[var(--accent-sage)] bg-[var(--accent-sage)] text-white dark:text-[#090909]'
                                : 'border-[var(--border-strong)]'
                            }`}
                          >
                            {active && <Check className="h-3 w-3" strokeWidth={2.5} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Slide 3: Multi-select purposes */}
              {step === 3 && (
                <>
                  <div className="space-y-1.5">
                    <h2 className="font-serif text-[26px] sm:text-3xl font-medium text-[var(--text-primary)] leading-tight">
                      What brings you here?
                    </h2>
                    <p className="text-[14px] text-[var(--text-secondary)]">
                      Pick one, a few, or all of them.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {PURPOSES.map((p) => {
                      const active = primaryPurposes.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={active}
                          onClick={() => togglePurpose(p)}
                          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-[13px] font-medium transition-colors ${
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
                </>
              )}

              {/* Slide 4: Help companion know you */}
              {step === 4 && (
                <>
                  <div className="space-y-1.5">
                    <h2 className="font-serif text-[26px] sm:text-3xl font-medium text-[var(--text-primary)] leading-tight">
                      Help {companionName} know you
                    </h2>
                    <p className="text-[14px] text-[var(--text-secondary)]">
                      Just 3 quick taps so replies feel like you.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        Daily rhythm
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {ROUTINES.map((r) => {
                          const active = routinePreference === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setRoutinePreference(r)}
                              className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {r}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        How you like check-ins
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {CHECK_IN_STYLES.map((c) => {
                          const active = checkInStyle === c;
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setCheckInStyle(c)}
                              className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {c}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        Language
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {LANGUAGES.map((lang) => {
                          const active = preferredLanguage === lang;
                          return (
                            <button
                              key={lang}
                              type="button"
                              onClick={() => setPreferredLanguage(lang)}
                              className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {lang}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Slide 5: Optional Connect Apps */}
              {step === 5 && (
                <>
                  <div className="space-y-1.5">
                    <h2 className="font-serif text-[26px] sm:text-3xl font-medium text-[var(--text-primary)] leading-tight">
                      Connect apps (optional)
                    </h2>
                    <p className="text-[14px] text-[var(--text-secondary)]">
                      You can link these anytime later in Settings.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {/* Spotify */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <IntegrationBrandIcon provider="spotify" className="h-8 w-8 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-[var(--text-primary)]">Spotify</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {spotifyRecord?.status === 'connected'
                              ? 'Connected'
                              : spotifyConfigured
                                ? 'Playlists, insights & alarm'
                                : 'Available when enabled'}
                          </p>
                        </div>
                      </div>
                      {integrations && spotifyRecord?.status !== 'connected' && (
                        <button
                          type="button"
                          disabled={!spotifyConfigured || integrations.busyProvider === 'spotify'}
                          onClick={() => void integrations.onConnectOAuth('spotify')}
                          className="min-h-[36px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] disabled:opacity-45"
                        >
                          Connect
                        </button>
                      )}
                      {spotifyRecord?.status === 'connected' && (
                        <span className="rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-1 font-mono text-[11px] text-[var(--accent-sage)]">
                          Linked
                        </span>
                      )}
                    </div>

                    {/* Strava */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <IntegrationBrandIcon provider="strava" className="h-8 w-8 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-[var(--text-primary)]">Strava</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {stravaRecord?.status === 'connected'
                              ? 'Connected'
                              : stravaConfigured
                                ? 'Weekly movement trends'
                                : 'On hold for now'}
                          </p>
                        </div>
                      </div>
                      {integrations && stravaRecord?.status !== 'connected' && stravaConfigured && (
                        <button
                          type="button"
                          disabled={integrations.busyProvider === 'strava'}
                          onClick={() => void integrations.onConnectOAuth('strava')}
                          className="min-h-[36px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] disabled:opacity-45"
                        >
                          Connect
                        </button>
                      )}
                    </div>

                    {/* Screen Time */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <IntegrationBrandIcon provider="screentime" className="h-8 w-8 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-[var(--text-primary)]">Screen Time</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {screenTimeActive
                              ? 'Manual tracking ready'
                              : 'Web session timer & manual logs'}
                          </p>
                        </div>
                      </div>
                      {integrations && !screenTimeActive && (
                        <button
                          type="button"
                          onClick={async () => {
                            await integrations.onEnableScreenTime();
                            setScreenTimeHint('Ready inside Screen Time.');
                          }}
                          className="min-h-[36px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                        >
                          Enable
                        </button>
                      )}
                    </div>
                    {screenTimeHint && (
                      <p className="text-xs text-[var(--accent-sage)]">{screenTimeHint}</p>
                    )}
                    {integrations?.error && (
                      <p className="text-xs text-[#8f2d23] dark:text-[#f4b9b0]">{integrations.error}</p>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Navigation buttons */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => goTo(step - 1)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              {step === TOTAL_STEPS && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void finishOnboarding()}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Skip for now
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 disabled:opacity-55"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{step === TOTAL_STEPS ? 'Enter TheBook' : 'Next'}</span>
                {step < TOTAL_STEPS && !saving && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
