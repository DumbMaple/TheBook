import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Bell, CheckCircle2, ChevronDown, ChevronUp, Fingerprint, KeyRound, Link2, LogIn, LogOut, Mail, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import type { ReminderItem, UserProfile } from '../../types';
import { isPasskeySupported } from '../../lib/authCapabilities';
import { ScrollReveal } from '../MotionPrimitives';
import { ScrollTimePicker, format12HourLabel } from '../ScrollTimePicker';
import { PWAInstallButton } from '../PWAInstallButton';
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
  reminders,
  notificationPermission,
  onSignIn,
  onLinkGoogle,
  onLinkEmailPassword,
  onSendPasswordReset,
  onSignOut,
  onUpdateProfile,
  onRequestNotificationPermission,
  onSendTestNotification,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  connectedAppsController,
  focusConnectionsToken,
  onReplayTutorial,
}: {
  user: User | null;
  authError: string;
  authNotice?: string;
  authLoading?: boolean;
  profile: UserProfile;
  reminders: ReminderItem[];
  notificationPermission: NotificationPermission;
  onSignIn: () => void;
  onLinkGoogle?: () => Promise<boolean>;
  onLinkEmailPassword?: (password: string) => Promise<boolean>;
  onSendPasswordReset?: (email: string) => Promise<boolean>;
  onSignOut: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onRequestNotificationPermission: () => void;
  onSendTestNotification?: () => Promise<{ ok: boolean; message: string }>;
  onAddReminder: (title: string, time: string, recurring: ReminderItem['recurring'], date?: string) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  connectedAppsController?: ConnectedAppsControllerProps;
  focusConnectionsToken?: number;
  onReplayTutorial?: () => void;
}) {
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [nameSaved, setNameSaved] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('09:00');
  const [remRecurring, setRemRecurring] = useState<ReminderItem['recurring']>('daily');
  const [newCategory, setNewCategory] = useState('');
  const [linkPw, setLinkPw] = useState('');
  const [showLinkPw, setShowLinkPw] = useState(false);
  const [testNotifMsg, setTestNotifMsg] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [contactCategory, setContactCategory] = useState<
    'General Support' | 'Report a Problem' | 'Feature Suggestion' | 'Other'
  >('General Support');

  const providers = new Set(user?.providerData?.map((p) => p.providerId) || []);
  const hasGoogle = providers.has('google.com');
  const hasPassword = providers.has('password');
  const passkeyReady = isPasskeySupported();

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

  const handleAddRem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    onAddReminder(remTitle.trim(), remTime, remRecurring);
    setRemTitle('');
  };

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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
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

      {/* Notifications */}
      <ScrollReveal delay={0.1} className="paper-card rounded-2xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-2xl font-medium text-[var(--text-primary)]">Notifications</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)] max-w-md">
              Delivered to your notification bar. Add to Home Screen for best reliability.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onRequestNotificationPermission}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)] whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5" />
              {notificationPermission === 'granted'
                ? 'Alerts enabled'
                : notificationPermission === 'denied'
                  ? 'Blocked in browser'
                  : 'Enable alerts'}
            </button>
            {onSendTestNotification && (
              <button
                type="button"
                onClick={async () => {
                  const res = await onSendTestNotification();
                  setTestNotifMsg(res.message);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive-soft)] px-3.5 py-2 text-xs font-medium text-[var(--accent-sage)] hover:opacity-90 whitespace-nowrap shrink-0"
              >
                Send test alert
              </button>
            )}
          </div>
        </div>
        {testNotifMsg && <p className="text-xs text-[var(--accent-sage)]">{testNotifMsg}</p>}

        <form onSubmit={handleAddRem} className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-center">
          <input
            type="text"
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="e.g., Evening diary check-in"
            aria-label="New reminder title"
            className="sm:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
          />
          <ScrollTimePicker
            value={remTime}
            onChange={setRemTime}
            ariaLabel="Reminder time"
            className="sm:col-span-3"
          />
          <select
            value={remRecurring}
            onChange={(e) => setRemRecurring(e.target.value as ReminderItem['recurring'])}
            aria-label="Reminder schedule"
            className="sm:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
          >
            <option value="daily">Daily</option>
            <option value="weekdays">Weekdays</option>
            <option value="weekly">Weekly</option>
            <option value="none">Once</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--accent-olive)] px-4 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>

        <div className="divide-y divide-[var(--border-hairline)]">
          {reminders.map((rem) => (
            <div key={rem.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className={`text-sm font-medium ${rem.enabled ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] line-through'}`}>
                  {rem.title}
                </p>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {format12HourLabel(rem.time)} · {rem.recurring}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleReminder(rem.id)}
                  className={`rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                    rem.enabled
                      ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                  }`}
                >
                  {rem.enabled ? 'On' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReminder(rem.id)}
                  aria-label={`Delete reminder "${rem.title}"`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-500/12 hover:text-[#8f2d23] dark:hover:text-[#f4b9b0]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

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
            <h2 className="text-xl font-medium text-[var(--text-primary)]">Quick tour</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Walk through TheBook&apos;s main features again anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={onReplayTutorial}
            className="min-h-[42px] shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-soft)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper)]"
          >
            Replay tutorial
          </button>
        </ScrollReveal>
      )}
    </div>
  );
}
