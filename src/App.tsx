/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Home,
  MessageCircle,
  Moon,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import type { DiaryEntry, HabitItem, MemoryItem, NavSection, Priority, TaskItem } from './types';
import { useBookStore } from './hooks/useBookStore';
import { useConnectedApps } from './hooks/useConnectedApps';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmDialog } from './components/ConfirmDialog';
import { TaskModal, type TaskFormPayload } from './components/TaskModal';
import { TBLogo } from './components/Doodles';
import { StarryBackground } from './components/StarryBackground';
import { PageShellTransition, ScrollProgressBar } from './components/MotionPrimitives';
import { HomeView } from './components/views/HomeView';
import { TasksView } from './components/views/TasksView';
import { DiaryView } from './components/views/DiaryView';
import { CompanionView } from './components/views/CompanionView';
import { CalendarView } from './components/views/CalendarView';
import { InsightsView } from './components/views/InsightsView';
import { SettingsView } from './components/views/SettingsView';
import { AuthScreens } from './components/auth/AuthScreens';
import { OnboardingScreen } from './components/auth/OnboardingScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SidebarConnectedApps } from './components/ConnectedAppsPanels';
import { todayISO } from './utils/planner';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tasks', label: 'My Tasks', icon: CheckSquare },
  { id: 'diary', label: 'My Diary', icon: BookOpen },
  { id: 'companion', label: 'Milo', icon: MessageCircle },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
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
  const [section, setSection] = useState<NavSection>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(undefined);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [sharedDiaryEntry, setSharedDiaryEntry] = useState<DiaryEntry | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [focusConnectionsToken, setFocusConnectionsToken] = useState(0);

  const unreadCount = store.notifications.filter((n) => !n.read).length;

  const openNewTask = (dateIso?: string) => {
    setEditingTask(null);
    setModalDefaultDate(dateIso !== undefined ? dateIso : todayISO());
    setTaskModalOpen(true);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setModalDefaultDate(undefined);
    setTaskModalOpen(true);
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
  };

  const handleShareEntry = (entry: DiaryEntry) => {
    setSharedDiaryEntry(entry);
    setSection('companion');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (next: NavSection) => {
    setSection(next);
    setNotifOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenConnections = () => {
    setSection('settings');
    setNotifOpen(false);
    setFocusConnectionsToken((n) => n + 1);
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
        onToggleTheme={toggleTheme}
        onComplete={store.completeOnboarding}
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

          <SidebarConnectedApps
            records={connected.records}
            collapsed={sidebarCollapsed}
            onOpenConnections={handleOpenConnections}
          />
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
              onClick={() => {
                setNotifOpen((o) => !o);
                if (!notifOpen && unreadCount > 0) store.markAllNotificationsRead();
              }}
              aria-label="Open notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="sr-only">{unreadCount} unread reminders</span>
              )}
              {unreadCount > 0 && (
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

            {/* In-app Notification Center Popover */}
            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  className="paper-card fixed sm:absolute right-4 sm:right-0 top-14 sm:top-12 z-40 w-[calc(100vw-2rem)] sm:w-80 rounded-2xl p-4"
                >
                  <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border-hairline)]">
                    <h3 className="font-serif text-lg font-medium text-[var(--text-primary)]">
                      Gentle reminders
                    </h3>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Close
                    </button>
                  </div>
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
                </motion.div>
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

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-8 pt-7 pb-24 md:pb-12">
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
                  onDeleteTask={(item) => setPendingDelete({ kind: 'task', item })}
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
                  onDeleteTask={(item) => setPendingDelete({ kind: 'task', item })}
                  onAddCategory={handleAddCategory}
                  onAddHabit={(name, cat) => void store.addHabit(name, cat)}
                  onToggleHabitToday={(id, dateIso) => void store.toggleHabitToday(id, dateIso)}
                  onDeleteHabit={(item) => setPendingDelete({ kind: 'habit', item })}
                />
              )}

              {section === 'diary' && (
                <DiaryView
                  entries={store.diaryEntries}
                  memories={store.memories}
                  companionName={store.profile.companionName}
                  onSaveEntry={(payload, editId) => void store.saveDiaryEntry(payload, editId)}
                  onDeleteEntry={(item) => setPendingDelete({ kind: 'diary', item })}
                  onShareEntryWithCompanion={handleShareEntry}
                  onAddMemory={store.addMemory}
                  onDeleteMemory={(item) => setPendingDelete({ kind: 'memory', item })}
                />
              )}

              {section === 'companion' && (
                <CompanionView
                  profile={store.profile}
                  tasks={store.tasks}
                  messages={store.companionMessages}
                  sharedDiaryEntry={sharedDiaryEntry}
                  connectedContext={connected.miloConnectedContext}
                  onClearSharedDiary={() => setSharedDiaryEntry(null)}
                  onUpdateProfile={(patch) => void store.updateProfile(patch)}
                  onAppendMessage={(msg) => void store.appendCompanionMessage(msg)}
                  onUpdateSuggestedStatus={store.updateSuggestedTaskStatus}
                  onClearHistory={() => setPendingDelete({ kind: 'chat' })}
                  onConfirmAddTask={(payload: TaskFormPayload) => void store.saveTask(payload)}
                />
              )}

              {section === 'calendar' && (
                <CalendarView
                  tasks={store.tasks}
                  onToggleTask={(id) => void store.toggleTask(id)}
                  onOpenNewTaskForDate={(dateIso) => openNewTask(dateIso)}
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
                  }}
                  focusConnectionsToken={focusConnectionsToken}
                />
              )}
            </PageShellTransition>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile bottom navigation bar — compact height under 15% cap */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/97 h-16 px-1"
      >
        {[
          { id: 'home' as NavSection, label: 'Home', icon: Home },
          { id: 'tasks' as NavSection, label: 'Tasks', icon: CheckSquare },
          { id: 'diary' as NavSection, label: 'Diary', icon: BookOpen },
          { id: 'companion' as NavSection, label: 'Milo', icon: MessageCircle },
          { id: 'calendar' as NavSection, label: 'Cal', icon: CalendarDays },
          { id: 'insights' as NavSection, label: 'Insights', icon: BarChart3 },
          { id: 'settings' as NavSection, label: 'More', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              aria-label={item.label}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[var(--accent-sage)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Task Create / Edit Modal */}
      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        defaultDueDate={modalDefaultDate}
        categories={store.profile.customCategories}
        onSave={(payload, editId) => void store.saveTask(payload, editId)}
        onClose={() => setTaskModalOpen(false)}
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
        onCancel={() => setPendingDelete(null)}
      />
      <OfflineIndicator />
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
