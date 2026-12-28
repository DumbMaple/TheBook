import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Bell, CheckCircle2, ChevronDown, ChevronUp, Fingerprint, KeyRound, Link2, Loader2, LogIn, LogOut, Mail, Moon, Sun } from 'lucide-react';
import type { UserProfile } from '../../types';
import { isPasskeySupported } from '../../lib/authCapabilities';
import {
  getTaskPushStatus,
  isIOSInstallRequired,
  isPushSupported,
  sendTaskTestPush,
  subscribeTaskPush,
  unsubscribeTaskPush,
} from '../../lib/pushClient';
import { ScrollReveal } from '../MotionPrimitives';
import { OwnerPushSettings } from '../OwnerPushSettings';
import {
  ConnectionsSettingsSection,
  type ConnectedAppsControllerProps,
} from '../ConnectedAppsPanels';

export function SettingsView({
  user,
  authError,
  authNotice,
  authLoading,
  profile,
  notificationPermission,
  onSignIn,
  onLinkGoogle,
  onLinkEmailPassword,
  onSendPasswordReset,
  onSignOut,
  onUpdateProfile,
  onRefreshNotificationPermission,
  connectedAppsController,
  focusConnectionsToken,
  onReplayTutorial,
}: {
  user: User | null;
  authError: string;
  authNotice?: string;
  authLoading?: boolean;
  profile: UserProfile;
  notificationPermission: NotificationPermission;
  onSignIn: () => void;
  onLinkGoogle?: () => Promise<boolean>;
  onLinkEmailPassword?: (password: string) => Promise<boolean>;
  onSendPasswordReset?: (email: string) => Promise<boolean>;
  onSignOut: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onRefreshNotificationPermission?: () => void;
  connectedAppsController?: ConnectedAppsControllerProps;
  focusConnectionsToken?: number;
  onReplayTutorial?: () => void;
}) {
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [nameSaved, setNameSaved] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [linkPw, setLinkPw] = useState('');
  const [showLinkPw, setShowLinkPw] = useState(false);
  const [taskPushSubscribed, setTaskPushSubscribed] = useState(false);
  const [taskPushConfigured, setTaskPushConfigured] = useState(false);
  const [taskPushBusy, setTaskPushBusy] = useState(false);
  const [taskPushMsg, setTaskPushMsg] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [contactCategory, setContactCategory] = useState<
    'General Support' | 'Report a Problem' | 'Feature Suggestion' | 'Other'
  >('General Support');

  const providers = new Set(user?.providerData?.map((p) => p.providerId) || []);
  const hasGoogle = providers.has('google.com');
  const hasPassword = providers.has('password');
  const passkeyReady = isPasskeySupported();
  const iosNeedsInstall = isIOSInstallRequired();
  const pushSupported = isPushSupported();

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    void getTaskPushStatus().then((status) => {
      if (!active) return;
      setTaskPushConfigured(status.configured);
      setTaskPushSubscribed(status.subscribedOnThisDevice);
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!focusConnectionsToken) return;
    const timer = window.setTimeout(() => {
      document.getElementById('connections-settings')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [focusConnectionsToken]);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (!clean) return;
    onUpdateProfile({ displayName: clean });
    setNameSaved(true);
    window.setTimeout(() => setNameSaved(false), 2000);
  };

  const handleToggleTaskAlerts = async () => {
    setTaskPushBusy(true);
    setTaskPushMsg('');
    try {
      if (taskPushSubscribed) {
        const res = await unsubscribeTaskPush();
        setTaskPushSubscribed(false);
        setTaskPushMsg(res.message);
      } else {
        const res = await subscribeTaskPush();
        onRefreshNotificationPermission?.();
        if (res.ok) {
          setTaskPushSubscribed(true);
        }
        setTaskPushMsg(res.message);
      }
    } finally {
      setTaskPushBusy(false);
    }
  };

  const taskAlertsStatusText = iosNeedsInstall
    ? 'Install app required on iOS'
    : !pushSupported
      ? 'Not supported in this browser'
      : notificationPermission === 'denied'
        ? 'Blocked in browser settings'
        : taskPushSubscribed && notificationPermission === 'granted'
          ? 'Active'
          : !taskPushConfigured && notificationPermission === 'granted'
            ? 'Active while app is open'
            : 'Tap to enable';

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategory.trim();
    if (!clean) return;
    if (!profile.customCategories.includes(clean) && profile.customCategories.length < 20) {
      onUpdateProfile({ customCategories: [...profile.customCategories, clean] });
    }
    setNewCategory('');
  };

  const handleRemoveCategory = (cat: string) => {
    if (profile.customCategories.length <= 1) return;
    onUpdateProfile({
      customCategories: profile.customCategories.filter((c) => c !== cat),
    });
  };

  return (
    <div className="space-y-8 pb-12 max-w-4xl">
      <ScrollReveal>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-sage)]">
            Make yourself at home
          </p>
          <h1 className="mt-1 text-4xl font-medium tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Manage your account, theme, and alerts.
          </p>
        </div>
      </ScrollReveal>

      {/* Account */}
      <ScrollReveal className="paper-card rounded-2xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-medium text-[var(--text-primary)]">Account</h2>
              {user?.emailVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-sage)]">
                  <CheckCircle2 className="h-3 w-3" /> Verified
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {user ? `Signed in as ${user.email || user.displayName}.` : 'Sign in to sync across devices.'}
            </p>
          </div>
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <LogIn className="h-4 w-4" />
              Sign in with Google
            </button>
          )}
        </div>

        {user && (
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/50 p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">Google OAuth</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {hasGoogle ? 'Linked to this account' : 'Not linked yet'}
                </p>
              </div>
              {hasGoogle ? (
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-sage)]">Linked</span>
              ) : (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onLinkGoogle?.()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-solid)]"
                >
                  <Link2 className="h-3 w-3" /> Link
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/50 p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">Email &amp; Password</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {hasPassword ? 'Password sign-in enabled' : 'Add a password fallback'}
                </p>
              </div>
              {hasPassword ? (
                <button
                  type="button"
                  disabled={authLoading || !user.email}
                  onClick={() => user.email && void onSendPasswordReset?.(user.email)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-solid)]"
                >
                  <KeyRound className="h-3 w-3" /> Reset
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowLinkPw((s) => !s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-solid)]"
                >
                  <Link2 className="h-3 w-3" /> Set up
                </button>
              )}
            </div>
          </div>
        )}

        {user && !hasPassword && showLinkPw && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!linkPw) return;
              const ok = await onLinkEmailPassword?.(linkPw);
              if (ok) {
                setLinkPw('');
                setShowLinkPw(false);
              }
            }}
            className="flex flex-col gap-2.5 sm:flex-row sm:items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/50 p-3.5"
          >
            <input
              type="password"
              value={linkPw}
              onChange={(e) => setLinkPw(e.target.value)}
              placeholder="Choose a strong password (8+ chars & number)"
              aria-label="New account password"
              className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3.5 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={authLoading}
              className="rounded-lg bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
            >
              Link password
            </button>
          </form>
        )}

        {passkeyReady && (
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Fingerprint className="h-3.5 w-3.5 text-[var(--accent-sage)]" />
            Passkeys (WebAuthn) are supported by your browser and queued for future rollout.
          </p>
        )}

        {authNotice && <p className="text-xs text-[var(--accent-sage)]">{authNotice}</p>}
        {authError && <p className="text-xs text-[#8f2d23] dark:text-[#f4b9b0]">{authError}</p>}
      </ScrollReveal>

      {/* Appearance */}
      <ScrollReveal delay={0.04} className="paper-card rounded-2xl p-6 sm:p-7">
        <div data-tour="settings-appearance" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-medium text-[var(--text-primary)]">Appearance</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Choose your theme.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateProfile({ theme: 'light' })}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                profile.theme === 'light'
                  ? 'bg-[var(--accent-olive)] text-white shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateProfile({ theme: 'dark' })}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                profile.theme === 'dark'
                  ? 'bg-[var(--accent-olive)] text-[#090909] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Black
            </button>
          </div>
        </div>
      </ScrollReveal>

      {/* Greeting */}
      <ScrollReveal delay={0.07} className="paper-card rounded-2xl p-6 sm:p-7 space-y-4">
        <div>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">Greeting</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Name shown on Home.
          </p>
        </div>

        <form onSubmit={handleSaveName} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="display-name-input" className="block text-xs font-medium text-[var(--text-secondary)]">
              Name
            </label>
            <input
              id="display-name-input"
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-sage)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
          >
            {nameSaved ? 'Saved' : 'Save'}
          </button>
        </form>
      </ScrollReveal>

      {/* Minimal 1-row Task Alerts toggle (outside-app Web Push triggered automatically by tasks) */}
      <ScrollReveal delay={0.1} className="paper-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div data-tour="settings-task-alerts" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
              <Bell className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-medium text-[var(--text-primary)] leading-tight">Task alerts</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)] truncate">{taskAlertsStatusText}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {taskPushSubscribed && (
              <button
                type="button"
                disabled={taskPushBusy}
                onClick={async () => {
                  setTaskPushBusy(true);
                  const res = await sendTaskTestPush();
                  setTaskPushMsg(res.message);
                  setTaskPushBusy(false);
                }}
                className="min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-[var(--accent-sage)] hover:bg-[var(--accent-olive-soft)] disabled:opacity-50"
              >
                Test
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={taskPushSubscribed}
              aria-label="Toggle outside-app task alerts"
              disabled={taskPushBusy || iosNeedsInstall || !pushSupported || notificationPermission === 'denied'}
              onClick={() => void handleToggleTaskAlerts()}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
                taskPushSubscribed
                  ? 'border-[var(--accent-sage)] bg-[var(--accent-olive)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-paper-soft)]'
              }`}
            >
              {taskPushBusy ? (
                <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin text-[var(--accent-sage)]" />
              ) : (
                <span
                  className={`inline-block h-5 w-5 transform rounded-full shadow-xs transition-transform ${
                    taskPushSubscribed
                      ? 'translate-x-6 bg-white dark:bg-[#090909]'
                      : 'translate-x-1 bg-[var(--text-muted)]'
                  }`}
                />
              )}
            </button>
          </div>
        </div>
        {taskPushMsg && <p className="text-xs text-[var(--accent-sage)]">{taskPushMsg}</p>}
        <OwnerPushSettings uid={user?.uid} />
      </ScrollReveal>

      {/* Connections (Spotify, Strava, Screen Time) */}
      {connectedAppsController && (
        <ConnectionsSettingsSection {...connectedAppsController} />
      )}

      {/* Categories */}
      <ScrollReveal delay={0.14} className="paper-card rounded-2xl p-6 sm:p-7 space-y-4">
        <div>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">Categories</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Group your tasks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.customCategories.map((cat) => (
            <span
              key={cat}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            >
              {cat}
              {profile.customCategories.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveCategory(cat)}
                  aria-label={`Remove category ${cat}`}
                  className="text-[var(--text-muted)] hover:text-[#8f2d23] dark:hover:text-[#f4b9b0]"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
        <form onSubmit={handleAddCategory} className="flex items-center gap-2 max-w-sm">
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Add category..."
            aria-label="Add custom category"
            className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
          >
            Add
          </button>
        </form>
      </ScrollReveal>

      {/* Contact Us */}
      <ScrollReveal delay={0.16} className="paper-card rounded-2xl p-6 sm:p-7 space-y-4">
        <button
          type="button"
          onClick={() => setContactOpen((prev) => !prev)}
          aria-expanded={contactOpen}
          className="flex w-full items-center justify-between gap-4 text-left"
        >
          <div className="min-w-0">
            <h2 className="text-2xl font-medium text-[var(--text-primary)]">Contact Us</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Need help with TheBook? We&apos;re here to listen.
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)]">
            {contactOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {contactOpen && (
          <div className="space-y-5 border-t border-[var(--border-hairline)] pt-5">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Enquiry category
              </p>
              <div className="flex flex-wrap gap-2">
                {(['General Support', 'Report a Problem', 'Feature Suggestion', 'Other'] as const).map(
                  (cat) => {
                    const active = contactCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setContactCategory(cat)}
                        className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4">
              <div className="min-w-0 space-y-0.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Support email
                </p>
                <p className="font-mono text-sm text-[var(--text-primary)] break-all">
                  dumbmaplecore@gmail.com
                </p>
                <p className="text-[12px] text-[var(--text-muted)]">
                  We&apos;ll notify you when we send a reply.
                </p>
              </div>
              <a
                href={`mailto:dumbmaplecore@gmail.com?subject=${encodeURIComponent(
                  `[TheBook] ${contactCategory}`,
                )}`}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
              >
                <Mail className="h-4 w-4" />
                Send an Email
              </a>
            </div>
          </div>
        )}
      </ScrollReveal>

      {/* Quick Tour Replay */}
      {onReplayTutorial && (
        <ScrollReveal delay={0.18} className="paper-card rounded-2xl p-6 sm:p-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-medium text-[var(--text-primary)]">Walkthrough</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Take the guided arrow tour across TheBook again anytime.
            </p>
          </div>
          <button
            type="button"
            data-tour="settings-replay-tour"
            onClick={onReplayTutorial}
            className="min-h-[42px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-soft)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper)]"
          >
            Replay walkthrough
          </button>
        </ScrollReveal>
      )}
    </div>
  );
}
