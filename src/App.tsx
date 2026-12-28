/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Home,
  Link2,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type { DiaryEntry, HabitItem, MemoryItem, NavSection, Priority, TaskItem } from './types';
import { useBookStore } from './hooks/useBookStore';
import { useConnectedApps } from './hooks/useConnectedApps';
import { useNavigationHistory, type OverlayId } from './hooks/useNavigationHistory';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmDialog } from './components/ConfirmDialog';
import { TaskModal, type TaskFormPayload } from './components/TaskModal';
import { TBLogo } from './components/Doodles';
import { MiloAvatar, readMiloAvatar } from './components/MiloAvatar';
import { SpotifyIcon, StravaIcon } from './components/IntegrationIcons';
import { StarryBackground } from './components/StarryBackground';
import { PAPER_EASE, PageShellTransition, ScrollProgressBar } from './components/MotionPrimitives';
import { HomeView } from './components/views/HomeView';
import { TasksView } from './components/views/TasksView';
import { DiaryView } from './components/views/DiaryView';
import { FloatingCompanion } from './components/FloatingCompanion';
import {
  AppTutorial,
  CURRENT_TUTORIAL_VERSION,
  readLocalTutorialVersion,
  writeLocalTutorialVersion,
} from './components/AppTutorial';
import { CalendarView } from './components/views/CalendarView';
import { ScreenTimeView } from './components/views/ScreenTimeView';
import { SpotifyView } from './components/views/SpotifyView';
import { StravaView } from './components/views/StravaView';
import { InsightsView } from './components/views/InsightsView';
import { SettingsView } from './components/views/SettingsView';
import { AuthScreens } from './components/auth/AuthScreens';
import { OnboardingScreen } from './components/auth/OnboardingScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { todayISO } from './utils/planner';
import { AUTHOR_NOTES } from './data/releaseNotes';

const RELEASE_SEEN_KEY = 'the_book_seen_release_v1';

function readSeenReleaseId(): string {
  try {
    return localStorage.getItem(RELEASE_SEEN_KEY) || '';
  } catch {
    return '';
  }
}

function writeSeenReleaseId(id: string): void {
  try {
    if (id) localStorage.setItem(RELEASE_SEEN_KEY, id);
  } catch {
    // Ignore storage errors gracefully
  }
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tasks', label: 'My Tasks', icon: CheckSquare },
  { id: 'diary', label: 'My Diary', icon: BookOpen },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'screentime', label: 'Screen Time', icon: Clock },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

type PendingDelete =
  | { kind: 'task'; item: TaskItem }
  | { kind: 'diary'; item: DiaryEntry }
  | { kind: 'habit'; item: HabitItem }
  | { kind: 'memory'; item: MemoryItem }
  | { kind: 'chat' }
  | null;

function BookAppShell() {
  const store = useBookStore();
  const connected = useConnectedApps({
    uid: store.user?.uid,
    authReady: store.authReady,
    isVerifiedSession: store.isVerifiedSession,
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(undefined);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [sharedDiaryEntry, setSharedDiaryEntry] = useState<DiaryEntry | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'notes' | 'reminders'>('notes');
  const [seenReleaseId, setSeenReleaseId] = useState<string>(() => readSeenReleaseId());
  const [calendarDaySheetOpen, setCalendarDaySheetOpen] = useState(false);
  const [spotifySettingsOpen, setSpotifySettingsOpen] = useState(false);
  const [companionOpen, setCompanionOpen] = useState(false);
  const [openDiaryEntryId, setOpenDiaryEntryId] = useState<string | null>(null);
  const [tutorialDismissed, setTutorialDismissed] = useState(false);
  const [tutorialForcedOpen, setTutorialForcedOpen] = useState(false);
  const [focusConnectionsToken, setFocusConnectionsToken] = useState(0);

  const syncOverlayFromHistory = useCallback((overlay: OverlayId | null) => {
    setMoreOpen(overlay === 'more');
    setTaskModalOpen(overlay === 'task-modal');
    setNotifOpen(overlay === 'notifications');
    setCalendarDaySheetOpen(overlay === 'calendar-day');
    setSpotifySettingsOpen(overlay === 'spotify-settings');
    if (overlay !== 'confirm-delete') {
      setPendingDelete(null);
    }
  }, []);

  const { section, navigateTo, pushOverlay, closeOverlay } = useNavigationHistory(syncOverlayFromHistory);

  const latestRelease = AUTHOR_NOTES[0];
  const hasUnreadRelease = Boolean(latestRelease && seenReleaseId !== latestRelease.id);
  const unreadCount = store.notifications.filter((n) => !n.read).length;
  const bellHasUnread = unreadCount > 0 || hasUnreadRelease;
  const spotifyConnected = connected.records.spotify.status === 'connected';
  const stravaConnected = connected.records.strava.status === 'connected';
  const connectedCount = (spotifyConnected ? 1 : 0) + (stravaConnected ? 1 : 0);

  const markLatestReleaseSeen = () => {
    if (!latestRelease) return;
    if (seenReleaseId !== latestRelease.id) {
      setSeenReleaseId(latestRelease.id);
      writeSeenReleaseId(latestRelease.id);
    }
  };

  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeOverlay('notifications');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notifOpen, closeOverlay]);

  const openNewTask = (dateIso?: string) => {
    setEditingTask(null);
    setModalDefaultDate(dateIso !== undefined ? dateIso : todayISO());
    setMoreOpen(false);
    setNotifOpen(false);
    setTaskModalOpen(true);
    pushOverlay('task-modal');
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setModalDefaultDate(undefined);
    setMoreOpen(false);
    setNotifOpen(false);
    setTaskModalOpen(true);
    pushOverlay('task-modal');
  };

  const handleCloseTaskModal = () => {
    closeOverlay('task-modal');
  };

  const openDeleteConfirm = (next: PendingDelete) => {
    setPendingDelete(next);
    if (next) pushOverlay('confirm-delete');
  };

  const handleCancelDelete = () => {
    setPendingDelete(null);
    closeOverlay('confirm-delete');
  };

  const handleQuickAddTask = (title: string, priority: Priority = 'medium') => {
    void store.saveTask({
      title,
      notes: '',
      priority,
      category: store.profile.customCategories[0] || 'Personal',
      dueDate: todayISO(),
      dueTime: '',
      recurring: 'none',
    });
  };

  const handleAddCategory = (name: string) => {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    if (!store.profile.customCategories.includes(clean) && store.profile.customCategories.length < 20) {
      void store.updateProfile({ customCategories: [...store.profile.customCategories, clean] });
    }
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'task') void store.deleteTask(pendingDelete.item.id);
    if (pendingDelete.kind === 'diary') void store.deleteDiaryEntry(pendingDelete.item.id);
    if (pendingDelete.kind === 'habit') void store.deleteHabit(pendingDelete.item.id);
    if (pendingDelete.kind === 'memory') store.deleteMemory(pendingDelete.item.id);
    if (pendingDelete.kind === 'chat') void store.clearCompanionHistory();
    setPendingDelete(null);
    closeOverlay('confirm-delete');
  };

  const handleShareEntry = (entry: DiaryEntry) => {
    setSharedDiaryEntry(entry);
    setCompanionOpen(true);
  };

  const handleNavigate = (next: NavSection) => {
    if (next === 'companion') {
      setMoreOpen(false);
      setNotifOpen(false);
      setCompanionOpen(true);
      return;
    }
    setMoreOpen(false);
    setNotifOpen(false);
    navigateTo(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenConnections = () => {
    setMoreOpen(false);
    setNotifOpen(false);
    navigateTo('settings');
    setFocusConnectionsToken((n) => n + 1);
  };

  const handleToggleMore = () => {
    if (moreOpen) {
      closeOverlay('more');
    } else {
      setNotifOpen(false);
      setMoreOpen(true);
      pushOverlay('more');
    }
  };

  const handleToggleNotifications = () => {
    if (notifOpen) {
      closeOverlay('notifications');
    } else {
      setMoreOpen(false);
      if (hasUnreadRelease) {
        setNotifTab('notes');
        markLatestReleaseSeen();
      } else if (unreadCount > 0) {
        setNotifTab('reminders');
      }
      setNotifOpen(true);
      pushOverlay('notifications');
      if (unreadCount > 0) store.markAllNotificationsRead();
    }
  };

  // Protected route gate: loading -> auth screens -> onboarding -> authenticated workspace
  if (!store.authReady) {
    return (
      <div className="relative min-h-screen w-full flex flex-col items-center justify-center gap-3 text-[var(--text-primary)]">
        <StarryBackground />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <TBLogo className="h-10 w-10 text-[var(--text-primary)] animate-pulse" />
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-sage)]">
            Opening your sanctuary...
          </p>
        </div>
      </div>
    );
  }

  const toggleTheme = () =>
    void store.updateProfile({
      theme: store.profile.theme === 'dark' ? 'light' : 'dark',
    });

  if (
    !store.user ||
    !store.isVerifiedSession ||
    store.authView === 'verified' ||
    store.authView === 'reset'
  ) {
    return (
      <AuthScreens
        mode={!store.user && store.authView === 'verify' ? 'verify' : store.authView}
        theme={store.profile.theme}
        user={store.user}
        loading={store.authLoading}
        error={store.authError}
        notice={store.authNotice}
        resetEmail={store.resetEmail}
        hasResetCode={store.hasResetCode}
        pendingGoogleLink={store.pendingGoogleLink}
        pendingEmailHint={store.pendingEmailHint}
        onToggleTheme={toggleTheme}
        onNavigate={store.navigateAuth}
        onGoogleSignIn={store.signInWithGoogle}
        onEmailSignIn={store.signInWithEmail}
        onEmailSignUp={store.registerWithEmail}
        onResendVerification={store.resendVerificationEmail}
        onCheckVerified={store.checkEmailVerified}
        onForgotPassword={store.sendPasswordReset}
        onConfirmReset={store.confirmReset}
        onSignOut={store.signOutUser}
        onContinueAfterVerified={() => store.navigateAuth('login')}
      />
    );
  }

  if (!store.profileLoaded) {
    return (
      <div className="relative min-h-screen w-full flex flex-col items-center justify-center gap-3 text-[var(--text-primary)]">
        <StarryBackground />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <TBLogo className="h-10 w-10 text-[var(--text-primary)] animate-pulse" />
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-sage)]">
            Loading your pages...
          </p>
        </div>
      </div>
    );
  }

  if (!store.profile.onboardingCompleted) {
    return (
      <OnboardingScreen
        initialName={store.profile.displayName || store.user.displayName || ''}
        theme={store.profile.theme}
        companionName={store.profile.companionName || 'Milo'}
        onToggleTheme={toggleTheme}
        onComplete={store.completeOnboarding}
        integrations={{
          records: connected.records,
          config: connected.config,
          busyProvider: connected.busyProvider,
          error: connected.error,
          notice: connected.notice,
          onConnectOAuth: connected.connectOAuth,
          onEnableScreenTime: connected.enableScreenTimeTracking,
        }}
      />
    );
  }

  return (
    <div className="relative min-h-screen text-[var(--text-primary)]">
      <StarryBackground />
      <ScrollProgressBar />
      <div className="relative z-10 min-h-screen flex">
      {/* Desktop & Tablet Collapsible Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/96 transition-[width] duration-200 ${
          sidebarCollapsed ? 'md:w-20' : 'md:w-64'
        }`}
      >
        {/* Brand */}
        <div className={`flex items-center ${sidebarCollapsed ? 'flex-col justify-center gap-1 py-3' : 'justify-between px-5'} min-h-20 border-b border-[var(--border-hairline)]`}>
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            aria-label="The Book home"
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 group"
          >
            <TBLogo className="h-9 w-9 text-[var(--text-primary)] transition-transform duration-300 group-hover:scale-105" />
            {!sidebarCollapsed && (
              <span className="font-serif text-[22px] italic font-medium tracking-tight text-[var(--text-primary)]">
                The Book
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                } py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && (
                  <span>{item.id === 'companion' ? store.profile.companionName || 'Milo' : item.label}</span>
                )}
              </button>
            );
          })}

          {/* First-class Spotify & Strava main nav items — shown dynamically once connected */}
          {(spotifyConnected || stravaConnected) && (
            <div className="pt-3 mt-3 border-t border-[var(--border-hairline)] space-y-1">
              {spotifyConnected && (
                <button
                  type="button"
                  onClick={() => handleNavigate('spotify')}
                  title={sidebarCollapsed ? 'Spotify' : undefined}
                  aria-current={section === 'spotify' ? 'page' : undefined}
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                  } py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    section === 'spotify'
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SpotifyIcon monochrome className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span>Spotify</span>}
                </button>
              )}
              {stravaConnected && (
                <button
                  type="button"
                  onClick={() => handleNavigate('strava')}
                  title={sidebarCollapsed ? 'Strava' : undefined}
                  aria-current={section === 'strava' ? 'page' : undefined}
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                  } py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    section === 'strava'
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <StravaIcon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span>Strava</span>}
                </button>
              )}
            </div>
          )}
        </nav>

        {/* Sidebar Profile Section */}
        <div className={`border-t border-[var(--border-hairline)] p-4 ${sidebarCollapsed ? 'flex flex-col items-center gap-2' : 'space-y-3'}`}>
          {!sidebarCollapsed && (
            <div className="space-y-2.5">
              <div className="px-1">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                  Hi, {store.profile.displayName || 'Sunshine'}
                </p>
                <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                  {store.user ? 'Cloud synced' : 'Saved on this device'}
                </p>
              </div>
              <PWAInstallButton compact />
            </div>
          )}
          <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2' : 'justify-between'}`}>
            <button
              type="button"
              onClick={() =>
                void store.updateProfile({
                  theme: store.profile.theme === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label={store.profile.theme === 'dark' ? 'Switch to light theme' : 'Switch to black dark theme'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
            >
              {store.profile.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => openNewTask()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-3.5 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                New task
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean compact top bar (mobile brand + notifications + quick action) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/96 px-4 sm:px-8">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="md:hidden inline-flex items-center gap-2 font-serif text-lg italic font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <TBLogo className="h-7 w-7 text-[var(--text-primary)]" />
              <span>The Book</span>
            </button>
            <span className="hidden md:inline font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--text-muted)]">
              {section === 'companion'
                ? store.profile.companionName || 'Milo'
                : NAV_ITEMS.find((n) => n.id === section)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() =>
                void store.updateProfile({
                  theme: store.profile.theme === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label={store.profile.theme === 'dark' ? 'Switch to light theme' : 'Switch to black dark theme'}
              className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)]"
            >
              {store.profile.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleToggleNotifications}
              aria-label="Open notifications and author's notes"
              className="relative flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
            >
              <Bell className="h-4 w-4" />
              {bellHasUnread && (
                <span className="sr-only">
                  {hasUnreadRelease ? 'New update note available' : `${unreadCount} unread reminders`}
                </span>
              )}
              {bellHasUnread && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#B46E61]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => openNewTask()}
              aria-label="Add task"
              className={`inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-3.5 py-1.5 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap ${
                !sidebarCollapsed ? 'md:hidden' : ''
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add task</span>
            </button>

            {/* In-app Author's Notes + Notification Center Popover */}
            <AnimatePresence>
              {notifOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close notifications popover"
                    onClick={() => closeOverlay('notifications')}
                    className="fixed inset-0 z-30 cursor-default bg-transparent"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    className="paper-card fixed sm:absolute right-4 sm:right-0 top-14 sm:top-12 z-40 w-[calc(100vw-2rem)] sm:w-[22rem] rounded-2xl p-4"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
                      <div
                        role="tablist"
                        aria-label="Updates and reminders"
                        className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-0.5"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={notifTab === 'notes'}
                          onClick={() => {
                            setNotifTab('notes');
                            markLatestReleaseSeen();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            notifTab === 'notes'
                              ? 'bg-[var(--bg-paper-solid)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Author&apos;s Notes
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={notifTab === 'reminders'}
                          onClick={() => setNotifTab('reminders')}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            notifTab === 'reminders'
                              ? 'bg-[var(--bg-paper-solid)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Reminders
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => closeOverlay('notifications')}
                        className="min-h-[32px] px-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        Close
                      </button>
                    </div>

                    {notifTab === 'notes' ? (
                      <div className="mt-3 max-h-80 overflow-y-auto space-y-4 pr-0.5">
                        {AUTHOR_NOTES.map((note) => (
                          <article key={note.id} className="space-y-2 pb-3 border-b border-[var(--border-hairline)] last:border-b-0 last:pb-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--accent-sage)]">
                                {note.date}
                              </span>
                              {note.version && (
                                <span className="rounded-full bg-[var(--accent-olive-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--accent-sage)]">
                                  {note.version}
                                </span>
                              )}
                            </div>
                            <h3 className="font-serif text-[16px] font-medium text-[var(--text-primary)] leading-snug">
                              {note.title}
                            </h3>
                            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                              {note.summary}
                            </p>
                            <ul className="space-y-1 text-[12px] leading-relaxed text-[var(--text-muted)] list-disc pl-4">
                              {note.changes.map((line, i) => (
                                <li key={`${note.id}-${i}`}>{line}</li>
                              ))}
                            </ul>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2 max-h-72 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                        {store.notifications.length === 0 ? (
                          <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                            All quiet right now.
                          </p>
                        ) : (
                          store.notifications.map((n) => (
                            <div key={n.id} className="py-2.5">
                              <p className="text-xs font-medium text-[var(--text-primary)]">{n.title}</p>
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{n.body}</p>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </header>

        {store.syncNotice && (
          <div className="mx-auto mt-3 max-w-6xl px-4 sm:px-8 w-full">
            <p className="rounded-xl bg-[var(--accent-olive-soft)] px-4 py-2 text-xs text-[var(--accent-sage)]">
              {store.syncNotice}
            </p>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-8 pt-5 sm:pt-7 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-12">
          <AnimatePresence mode="wait">
            <PageShellTransition viewKey={section}>
              {section === 'home' && (
                <HomeView
                  profile={store.profile}
                  tasks={store.tasks}
                  habits={store.habits}
                  connectedApps={connected.records}
                  connectedContext={connected.miloConnectedContext}
                  onNavigate={handleNavigate}
                  onOpenConnections={handleOpenConnections}
                  onOpenNewTask={() => openNewTask()}
                  onEditTask={openEditTask}
                  onToggleTask={(id) => void store.toggleTask(id)}
                  onDeleteTask={(item) => openDeleteConfirm({ kind: 'task', item })}
                  onQuickAddTask={handleQuickAddTask}
                  onToggleHabitToday={(habitId) => void store.toggleHabitToday(habitId)}
                />
              )}

              {section === 'tasks' && (
                <TasksView
                  tasks={store.tasks}
                  habits={store.habits}
                  categories={store.profile.customCategories}
                  onOpenNewTask={() => openNewTask()}
                  onEditTask={openEditTask}
                  onToggleTask={(id) => void store.toggleTask(id)}
                  onDeleteTask={(item) => openDeleteConfirm({ kind: 'task', item })}
                  onAddCategory={handleAddCategory}
                  onAddHabit={(name, cat) => void store.addHabit(name, cat)}
                  onToggleHabitToday={(id, dateIso) => void store.toggleHabitToday(id, dateIso)}
                  onDeleteHabit={(item) => openDeleteConfirm({ kind: 'habit', item })}
                />
              )}

              {section === 'diary' && (
                <DiaryView
                  uid={store.user?.uid}
                  entries={store.diaryEntries}
                  memories={store.memories}
                  companionName={store.profile.companionName || 'Milo'}
                  openEntryId={openDiaryEntryId}
                  onClearOpenEntry={() => setOpenDiaryEntryId(null)}
                  onSaveEntry={(payload, editId) => void store.saveDiaryEntry(payload, editId)}
                  onDeleteEntry={(item) => openDeleteConfirm({ kind: 'diary', item })}
                  onShareEntryWithCompanion={handleShareEntry}
                  onAddMemory={store.addMemory}
                  onDeleteMemory={(item) => openDeleteConfirm({ kind: 'memory', item })}
                />
              )}

              {section === 'calendar' && (
                <CalendarView
                  uid={store.user?.uid}
                  tasks={store.tasks}
                  diaryEntries={store.diaryEntries}
                  onToggleTask={(id) => void store.toggleTask(id)}
                  onOpenNewTaskForDate={(dateIso) => openNewTask(dateIso)}
                  onEditTask={openEditTask}
                  onDeleteTask={(item) => openDeleteConfirm({ kind: 'task', item })}
                  onOpenDiaryEntry={(entry) => {
                    setOpenDiaryEntryId(entry.id);
                    handleNavigate('diary');
                  }}
                  mobileSheetOpen={calendarDaySheetOpen}
                  onOpenMobileSheet={() => {
                    setCalendarDaySheetOpen(true);
                    pushOverlay('calendar-day');
                  }}
                  onCloseMobileSheet={() => closeOverlay('calendar-day')}
                />
              )}

              {section === 'screentime' && (
                <ScreenTimeView
                  uid={store.user?.uid}
                  record={connected.records.screentime}
                  screenTimeLogs={connected.screenTimeLogs}
                  todayScreenTimeLog={connected.todayScreenTimeLog}
                  browserSessionMinutes={connected.browserSessionMinutes}
                  onEnableScreenTime={connected.enableScreenTimeTracking}
                  onSaveScreenTimeLog={connected.saveScreenTimeLog}
                  onDeleteScreenTimeLog={connected.deleteScreenTimeLog}
                />
              )}

              {section === 'spotify' && (
                <SpotifyView
                  uid={store.user?.uid}
                  userEmail={store.user?.email || ''}
                  userName={store.profile.displayName || store.user?.displayName || ''}
                  record={connected.records.spotify}
                  busy={connected.busyProvider === 'spotify'}
                  error={connected.error}
                  notice={connected.notice}
                  settingsOpen={spotifySettingsOpen}
                  onOpenSettings={() => {
                    setSpotifySettingsOpen(true);
                    pushOverlay('spotify-settings');
                  }}
                  onCloseSettings={() => closeOverlay('spotify-settings')}
                  onSync={() => connected.syncProvider('spotify')}
                  onToggleRetain={(next) => connected.toggleRetainOnDisconnect('spotify', next)}
                  onDisconnect={async () => {
                    await connected.disconnectProvider('spotify');
                    handleNavigate('settings');
                  }}
                  onReconnect={() => connected.connectOAuth('spotify')}
                />
              )}

              {section === 'strava' && (
                <StravaView
                  record={connected.records.strava}
                  busy={connected.busyProvider === 'strava'}
                  error={connected.error}
                  notice={connected.notice}
                  onSync={() => connected.syncProvider('strava')}
                  onDisconnect={async () => {
                    await connected.disconnectProvider('strava');
                    handleNavigate('settings');
                  }}
                  onReconnect={() => connected.connectOAuth('strava')}
                />
              )}

              {section === 'insights' && (
                <InsightsView
                  tasks={store.tasks}
                  diaryEntries={store.diaryEntries}
                  habits={store.habits}
                />
              )}

              {section === 'settings' && (
                <SettingsView
                  user={store.user}
                  authError={store.authError}
                  authNotice={store.authNotice}
                  authLoading={store.authLoading}
                  profile={store.profile}
                  reminders={store.reminders}
                  notificationPermission={store.notificationPermission}
                  onSignIn={() => void store.signInWithGoogle()}
                  onLinkGoogle={() => store.linkGoogleAccount()}
                  onLinkEmailPassword={(pw) => store.linkEmailPasswordAccount(pw)}
                  onSendPasswordReset={(em) => store.sendPasswordReset(em)}
                  onSignOut={() => void store.signOutUser()}
                  onUpdateProfile={(patch) => void store.updateProfile(patch)}
                  onRequestNotificationPermission={() => void store.requestNotificationPermission()}
                  onSendTestNotification={store.sendTestNotification}
                  onAddReminder={(title, time, recurring, date) =>
                    void store.addReminder(title, time, recurring, date)
                  }
                  onToggleReminder={(id) => void store.toggleReminder(id)}
                  onDeleteReminder={(id) => void store.deleteReminder(id)}
                  connectedAppsController={{
                    records: connected.records,
                    screenTimeLogs: connected.screenTimeLogs,
                    todayScreenTimeLog: connected.todayScreenTimeLog,
                    browserSessionMinutes: connected.browserSessionMinutes,
                    config: connected.config,
                    busyProvider: connected.busyProvider,
                    notice: connected.notice,
                    error: connected.error,
                    onConnectOAuth: connected.connectOAuth,
                    onSyncProvider: connected.syncProvider,
                    onDisconnectProvider: connected.disconnectProvider,
                    onToggleRetain: connected.toggleRetainOnDisconnect,
                    onEnableScreenTime: connected.enableScreenTimeTracking,
                    onSaveScreenTimeLog: connected.saveScreenTimeLog,
                    onDeleteScreenTimeLog: connected.deleteScreenTimeLog,
                    onOpenSection: (target) => handleNavigate(target),
                  }}
                  focusConnectionsToken={focusConnectionsToken}
                  onReplayTutorial={() => setTutorialForcedOpen(true)}
                />
              )}
            </PageShellTransition>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile 5-item bottom navigation bar with safe-area bottom inset */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 items-stretch border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/98 min-h-[64px] px-1 pb-[env(safe-area-inset-bottom,0px)]"
      >
        {[
          { id: 'home' as NavSection, label: 'Home', icon: Home },
          { id: 'tasks' as NavSection, label: 'Tasks', icon: CheckSquare },
          { id: 'diary' as NavSection, label: 'Diary', icon: BookOpen },
          { id: 'calendar' as NavSection, label: 'Calendar', icon: CalendarDays },
        ].map((item) => {
          const Icon = item.icon;
          const active = !moreOpen && section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              aria-label={item.label}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-[var(--accent-sage)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="leading-none">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleToggleMore}
          aria-expanded={moreOpen}
          aria-label="More options"
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-medium transition-colors ${
            moreOpen ||
            section === 'companion' ||
            section === 'screentime' ||
            section === 'spotify' ||
            section === 'strava' ||
            section === 'insights' ||
            section === 'settings'
              ? 'text-[var(--accent-sage)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span className="leading-none">More</span>
        </button>
      </nav>

      {/* Mobile slide-up More sheet */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="md:hidden fixed inset-0 z-40 flex items-end bg-black/55"
            role="dialog"
            aria-modal="true"
            aria-label="More navigation"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeOverlay('more');
            }}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.24, ease: PAPER_EASE }}
              className="w-full rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-2"
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
              <div className="flex items-center justify-between px-1 pb-2 border-b border-[var(--border-hairline)]">
                <span className="font-serif text-xl font-medium text-[var(--text-primary)]">More</span>
                <button
                  type="button"
                  onClick={() => closeOverlay('more')}
                  aria-label="Close more menu"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-1 pt-1">
                <button
                  type="button"
                  onClick={() => handleNavigate('companion')}
                  className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                    section === 'companion'
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                  }`}
                >
                  <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[var(--border-hairline)]">
                    <MiloAvatar style={store.profile.miloAvatar || readMiloAvatar()} className="h-9 w-9" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-tight">
                      {store.profile.companionName || 'Milo'}
                    </span>
                    <span className="block text-[12px] text-[var(--text-muted)]">
                      Your AI companion &amp; check-ins
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('screentime')}
                  className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                    section === 'screentime'
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-paper-soft)] text-[var(--accent-sage)]">
                    <Clock className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-tight">Screen Time</span>
                    <span className="block text-[12px] text-[var(--text-muted)]">
                      Daily logs &amp; Zen Mode focus
                    </span>
                  </span>
                </button>

                {spotifyConnected && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('spotify')}
                    className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                      section === 'spotify'
                        ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-paper-soft)]">
                      <SpotifyIcon monochrome className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium leading-tight">Spotify</span>
                      <span className="block text-[12px] text-[var(--text-muted)]">
                        Playlists, insights &amp; alarms
                      </span>
                    </span>
                  </button>
                )}

                {stravaConnected && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('strava')}
                    className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                      section === 'strava'
                        ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-paper-soft)]">
                      <StravaIcon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium leading-tight">Strava</span>
                      <span className="block text-[12px] text-[var(--text-muted)]">
                        Activities &amp; weekly trends
                      </span>
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleNavigate('insights')}
                  className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                    section === 'insights'
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-paper-soft)] text-[var(--accent-sage)]">
                    <BarChart3 className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-tight">Insights</span>
                    <span className="block text-[12px] text-[var(--text-muted)]">
                      Completion trends &amp; mood breakdown
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenConnections}
                  className="flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-paper-soft)] text-[var(--accent-sage)]">
                    <Link2 className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-tight">Connected Apps</span>
                    <span className="block text-[12px] text-[var(--text-muted)]">
                      Spotify, Strava &amp; Screen Time
                    </span>
                  </span>
                  <span className="rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--accent-sage)] tabular-nums">
                    {connectedCount}/2
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('settings')}
                  className={`flex min-h-[54px] w-full items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                    section === 'settings'
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-paper-soft)] text-[var(--accent-sage)]">
                    <Settings className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-tight">Settings</span>
                    <span className="block text-[12px] text-[var(--text-muted)]">
                      Account, reminders &amp; preferences
                    </span>
                  </span>
                </button>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2.5">
                <PWAInstallButton />

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-2.5">
                    {store.profile.theme === 'dark' ? (
                      <Sun className="h-4 w-4 text-[var(--accent-sage)]" />
                    ) : (
                      <Moon className="h-4 w-4 text-[var(--accent-sage)]" />
                    )}
                    <span>{store.profile.theme === 'dark' ? 'Switch to Light mode' : 'Switch to Black mode'}</span>
                  </span>
                  <span className="font-mono text-[12px] text-[var(--text-muted)]">
                    {store.profile.theme === 'dark' ? 'Dark' : 'Light'}
                  </span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Task Create / Edit Modal */}
      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        defaultDueDate={modalDefaultDate}
        categories={store.profile.customCategories}
        onSave={(payload, editId) => void store.saveTask(payload, editId)}
        onClose={handleCloseTaskModal}
      />

      {/* Destructive Action Confirmation */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={
          pendingDelete?.kind === 'chat'
            ? 'Clear this conversation?'
            : pendingDelete?.kind === 'diary'
              ? 'Delete this diary page?'
              : pendingDelete?.kind === 'memory'
                ? 'Remove this memory photo?'
                : pendingDelete?.kind === 'habit'
                  ? 'Delete this habit?'
                  : 'Delete this task?'
        }
        message={
          pendingDelete?.kind === 'chat'
            ? `This removes your chat history with ${store.profile.companionName}. Your tasks and diary remain untouched.`
            : pendingDelete?.kind === 'diary'
              ? `"${pendingDelete.item.title || 'Untitled page'}" will be permanently removed.`
              : pendingDelete?.kind === 'memory'
                ? `"${pendingDelete.item.caption || 'This photo'}" will be removed from your local scrapbook.`
                : pendingDelete?.kind === 'habit'
                  ? `"${pendingDelete.item.name}" and its check-in history will be removed.`
                  : pendingDelete?.kind === 'task'
                    ? `"${pendingDelete.item.title}" will be permanently removed.`
                    : ''
        }
        confirmLabel="Remove"
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
      />
      <OfflineIndicator />

      {/* Global floating animated companion (hidden on Settings) */}
      <FloatingCompanion
        open={companionOpen}
        hidden={section === 'settings'}
        onOpen={() => setCompanionOpen(true)}
        onClose={() => setCompanionOpen(false)}
        profile={store.profile}
        tasks={store.tasks}
        messages={store.companionMessages}
        sharedDiaryEntry={sharedDiaryEntry}
        connectedContext={connected.miloConnectedContext}
        onClearSharedDiary={() => setSharedDiaryEntry(null)}
        onUpdateProfile={(patch) => void store.updateProfile(patch)}
        onAppendMessage={(msg) => void store.appendCompanionMessage(msg)}
        onUpdateSuggestedStatus={store.updateSuggestedTaskStatus}
        onUpdateCompletionStatus={store.updateSuggestedCompletionStatus}
        onClearHistory={() => openDeleteConfirm({ kind: 'chat' })}
        onConfirmAddTask={(payload: TaskFormPayload) => void store.saveTask(payload)}
        onMarkTaskDone={(taskId) => void store.toggleTask(taskId)}
      />

      {/* Versioned interactive tutorial — runs once for EVERY user (new, old, & owner) */}
      <AppTutorial
        open={
          tutorialForcedOpen ||
          (!tutorialDismissed &&
            (store.profile.tutorialVersionSeen ?? 0) !== CURRENT_TUTORIAL_VERSION &&
            readLocalTutorialVersion() !== CURRENT_TUTORIAL_VERSION)
        }
        companionName={store.profile.companionName || 'Milo'}
        onComplete={() => {
          setTutorialForcedOpen(false);
          setTutorialDismissed(true);
          writeLocalTutorialVersion(CURRENT_TUTORIAL_VERSION);
          void store.updateProfile({ tutorialVersionSeen: CURRENT_TUTORIAL_VERSION });
        }}
      />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BookAppShell />
      </MotionConfig>
    </ErrorBoundary>
  );
}
