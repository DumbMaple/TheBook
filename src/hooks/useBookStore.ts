import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseProfile,
  verifyPasswordResetCode,
  type OAuthCredential,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  EmailAuthProvider,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  mapFirebaseAuthError,
  normalizeEmail,
  validateEmail,
  validatePassword,
} from '../lib/authCapabilities';
import {
  cancelTaskPush,
  getTaskPushStatus,
  scheduleTaskPush,
} from '../lib/pushClient';
import {
  createDefaultProfile,
  DEFAULT_CATEGORIES,
} from '../data/seed';
import type {
  AuthViewMode,
  CompanionMessage,
  CompanionVibe,
  DiaryEntry,
  HabitItem,
  InAppNotification,
  MemoryItem,
  ReminderItem,
  TaskItem,
  UserProfile,
} from '../types';
import type { TaskFormPayload } from '../components/TaskModal';
import { addDaysISO, todayISO } from '../utils/planner';

const KEYS = {
  memories: 'the_book_memories_v1',
  theme: 'the_book_theme_v1',
};

function safeRead<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback();
    return JSON.parse(raw) as T;
  } catch {
    return fallback();
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota warnings gracefully
  }
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export interface OnboardingPayload {
  displayName: string;
  experienceLevel?: string;
  primaryPurpose: string;
  primaryPurposes?: string[];
  routinePreference: string;
  checkInStyle?: string;
  preferredLanguage?: string;
  morningCheckInTime: string;
  eveningCheckInTime: string;
  companionVibe?: CompanionVibe;
  remindersEnabled: boolean;
}

export function useBookStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authView, setAuthView] = useState<AuthViewMode>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [pendingGoogleLink, setPendingGoogleLink] = useState<OAuthCredential | null>(null);
  const [pendingEmailHint, setPendingEmailHint] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [profile, setProfile] = useState<UserProfile>(() => {
    const savedTheme = safeRead<string>(KEYS.theme, () => 'dark');
    return {
      ...createDefaultProfile('Sunshine', false),
      theme: savedTheme === 'light' ? 'light' : 'dark',
    };
  });
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [companionMessages, setCompanionMessages] = useState<CompanionMessage[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>(() =>
    safeRead<MemoryItem[]>(KEYS.memories, () => []),
  );
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default',
  );
  const lastFiredRef = useRef<Set<string>>(new Set());
  const companionMetaRef = useRef<
    Map<
      string,
      Pick<
        CompanionMessage,
        | 'suggestedTasks'
        | 'suggestedCompletions'
        | 'sharedDiaryTitle'
        | 'audioUrl'
        | 'audioDurationSec'
        | 'isVoiceNote'
        | 'createdAt'
      >
    >
  >(new Map());

  const clearFeedback = useCallback(() => {
    setAuthError('');
    setAuthNotice('');
  }, []);

  const navigateAuth = useCallback((next: AuthViewMode) => {
    setAuthError('');
    setAuthNotice('');
    setAuthView(next);
  }, []);

  // Sync dark mode class on <html> and dynamic PWA theme-color meta tag
  useEffect(() => {
    const root = document.documentElement;
    if (profile.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', profile.theme === 'dark' ? '#0d1016' : '#f2f5fa');
    }
    safeWrite(KEYS.theme, profile.theme);
  }, [profile.theme]);

  // Memories stay privately on device to avoid Firestore 1MB doc limits
  useEffect(() => {
    safeWrite(KEYS.memories, memories.slice(0, 40));
  }, [memories]);

  // Handle Firebase email action links (?mode=verifyEmail|resetPassword&oobCode=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (!mode || !oobCode) return;

    const cleanUrl = () => {
      window.history.replaceState({}, document.title, window.location.pathname);
    };

    if (mode === 'verifyEmail') {
      setAuthLoading(true);
      applyActionCode(auth, oobCode)
        .then(async () => {
          if (auth.currentUser) {
            await auth.currentUser.reload();
            await auth.currentUser.getIdToken(true);
            setUser(auth.currentUser);
          }
          setAuthNotice('Your email is verified.');
          setAuthView('verified');
        })
        .catch((err) => {
          setAuthError(mapFirebaseAuthError(err));
          setAuthView('verify');
        })
        .finally(() => {
          setAuthLoading(false);
          cleanUrl();
        });
    } else if (mode === 'resetPassword') {
      setAuthLoading(true);
      verifyPasswordResetCode(auth, oobCode)
        .then((email) => {
          setResetCode(oobCode);
          setResetEmail(email);
          setAuthView('reset');
        })
        .catch((err) => {
          setAuthError(mapFirebaseAuthError(err));
          setAuthView('forgot');
        })
        .finally(() => {
          setAuthLoading(false);
          cleanUrl();
        });
    }
  }, []);

  // Firebase auth observer (skipped test/connection probe because firestore.rules default-denies it)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileLoaded(false);
        setTasks([]);
        setDiaryEntries([]);
        setHabits([]);
        setCompanionMessages([]);
        setReminders([]);
      } else if (!nextUser.emailVerified) {
        setProfileLoaded(false);
        setAuthView((prev) => (prev === 'verified' || prev === 'reset' ? prev : 'verify'));
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid;
  const isVerifiedSession = Boolean(user && user.emailVerified);

  // Firestore real-time listeners strictly gated on verified authenticated session
  useEffect(() => {
    if (!authReady || !uid || !isVerifiedSession) return;

    const unsubs: Array<() => void> = [];

    const profileRef = doc(db, 'users', uid, 'profile', 'main');
    unsubs.push(
      onSnapshot(
        profileRef,
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setProfile({
              displayName: String(d.displayName || user?.displayName || 'Sunshine'),
              theme: d.theme === 'light' ? 'light' : 'dark',
              companionName: String(d.companionName || 'Milo'),
              companionVibe:
                d.companionVibe === 'coach' || d.companionVibe === 'calm' ? d.companionVibe : 'gentle',
              miloAvatar: d.miloAvatar === 'girl' ? 'girl' : 'boy',
              rememberChats: d.rememberChats !== false,
              storeChatHistory: d.storeChatHistory !== false,
              dailyIntention: String(d.dailyIntention || ''),
              dailyIntentionDate: String(d.dailyIntentionDate || todayISO()),
              remindersEnabled: Boolean(d.remindersEnabled),
              morningCheckInTime: String(d.morningCheckInTime || '09:00'),
              eveningCheckInTime: String(d.eveningCheckInTime || '21:00'),
              customCategories:
                Array.isArray(d.customCategories) && d.customCategories.length
                  ? d.customCategories.map(String)
                  : DEFAULT_CATEGORIES,
              // Existing profiles without an explicit false skip onboarding cleanly
              onboardingCompleted: d.onboardingCompleted !== false,
              experienceLevel: typeof d.experienceLevel === 'string' ? d.experienceLevel : undefined,
              primaryPurpose: typeof d.primaryPurpose === 'string' ? d.primaryPurpose : 'Daily planning',
              primaryPurposes: Array.isArray(d.primaryPurposes)
                ? d.primaryPurposes.map(String)
                : typeof d.primaryPurpose === 'string'
                  ? [d.primaryPurpose]
                  : ['Daily planning'],
              routinePreference: typeof d.routinePreference === 'string' ? d.routinePreference : 'Daytime',
              checkInStyle: typeof d.checkInStyle === 'string' ? d.checkInStyle : undefined,
              preferredLanguage: typeof d.preferredLanguage === 'string' ? d.preferredLanguage : undefined,
              tutorialVersionSeen: typeof d.tutorialVersionSeen === 'number' ? d.tutorialVersionSeen : 0,
              walkthroughVersionSeen:
                typeof d.walkthroughVersionSeen === 'number' ? d.walkthroughVersionSeen : 0,
              tourSeenPages:
                d.tourSeenPages && typeof d.tourSeenPages === 'object' && !Array.isArray(d.tourSeenPages)
                  ? Object.fromEntries(
                      Object.entries(d.tourSeenPages as Record<string, unknown>)
                        .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
                        .map(([k, v]) => [k, Number(v)]),
                    )
                  : {},
            });
            setProfileLoaded(true);
          } else {
            const initName = (user?.displayName || user?.email?.split('@')[0] || 'Sunshine')
              .split(' ')[0]
              .slice(0, 60);
            const initial = createDefaultProfile(initName, false);
            setProfile(initial);
            setDoc(profileRef, {
              ownerId: uid,
              ...initial,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
              .then(() => setProfileLoaded(true))
              .catch((err) => handleFirestoreError(err, OperationType.WRITE, `users/${uid}/profile/main`));
          }
        },
        (err) => {
          console.warn('[Firestore profile sync]', err.message);
          setSyncNotice('Could not sync your profile right now. Check your connection.');
        },
      ),
    );

    const tasksPath = `users/${uid}/tasks`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'tasks'), where('ownerId', '==', uid), limit(100)),
        (snap) => {
          const items: TaskItem[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || ''),
              notes: String(data.notes || ''),
              completed: Boolean(data.completed),
              priority:
                data.priority === 'high' || data.priority === 'low' ? data.priority : 'medium',
              category: String(data.category || 'Personal'),
              dueDate: String(data.dueDate || ''),
              dueTime: String(data.dueTime || ''),
              recurring:
                data.recurring === 'daily' || data.recurring === 'weekly' || data.recurring === 'monthly'
                  ? data.recurring
                  : 'none',
              completedAt: String(data.completedAt || ''),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          setTasks(items);
        },
        (err) => {
          console.warn('[Firestore tasks sync]', err.message);
          setSyncNotice('Tasks sync paused temporarily. Refresh to retry.');
        },
      ),
    );

    const diaryPath = `users/${uid}/diaryEntries`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'diaryEntries'), where('ownerId', '==', uid), limit(80)),
        (snap) => {
          const items: DiaryEntry[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || ''),
              body: String(data.body || ''),
              mode: data.mode === 'quick' ? 'quick' : 'deep',
              mood: (data.mood || 'Calm') as DiaryEntry['mood'],
              tags: Array.isArray(data.tags) ? data.tags.map(String).slice(0, 10) : [],
              entryDate: String(data.entryDate || todayISO()),
              entryTime: String(data.entryTime || '09:00'),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setDiaryEntries(items);
        },
        (err) => {
          console.warn('[Firestore diary sync]', err.message);
          setSyncNotice('Diary sync paused temporarily. Refresh to retry.');
        },
      ),
    );

    const habitsPath = `users/${uid}/habits`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'habits'), where('ownerId', '==', uid), limit(40)),
        (snap) => {
          const items: HabitItem[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name || ''),
              category: String(data.category || 'Wellness'),
              completedDates: Array.isArray(data.completedDates)
                ? data.completedDates.map(String).slice(-120)
                : [],
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          setHabits(items);
        },
        (err) => {
          console.warn('[Firestore habits sync]', err.message);
        },
      ),
    );

    const msgPath = `users/${uid}/companionMessages`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'companionMessages'), where('ownerId', '==', uid), limit(200)),
        (snap) => {
          const seenIds = new Set<string>();
          const items: CompanionMessage[] = snap.docs.map((d) => {
            seenIds.add(d.id);
            const data = d.data();
            const meta = companionMetaRef.current.get(d.id);
            const resolvedCreatedAt =
              data.createdAt instanceof Timestamp
                ? data.createdAt.toDate().toISOString()
                : typeof data.createdAt === 'string'
                  ? data.createdAt
                  : meta?.createdAt || new Date().toISOString();
            return {
              id: d.id,
              role: data.role === 'assistant' ? 'assistant' : 'user',
              text: String(data.text || ''),
              createdAt: resolvedCreatedAt,
              ...(meta?.suggestedTasks ? { suggestedTasks: meta.suggestedTasks } : {}),
              ...(meta?.suggestedCompletions ? { suggestedCompletions: meta.suggestedCompletions } : {}),
              ...(meta?.sharedDiaryTitle ? { sharedDiaryTitle: meta.sharedDiaryTitle } : {}),
              ...(meta?.audioUrl ? { audioUrl: meta.audioUrl } : {}),
              ...(meta?.audioDurationSec !== undefined ? { audioDurationSec: meta.audioDurationSec } : {}),
              ...(meta?.isVoiceNote ? { isVoiceNote: meta.isVoiceNote } : {}),
            };
          });
          setCompanionMessages((prev) => {
            // Preserve optimistic / session-only messages not yet echoed in snapshot
            const nowMs = Date.now();
            const extras = prev.filter((m) => {
              if (seenIds.has(m.id)) return false;
              const ageMs = nowMs - Date.parse(m.createdAt || '');
              return m.isVoiceNote || (Number.isFinite(ageMs) && ageMs < 60_000);
            });
            const merged = [...items, ...extras];
            merged.sort((a, b) => {
              const cmp = a.createdAt.localeCompare(b.createdAt);
              return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
            });
            return merged.slice(-80);
          });
        },
        (err) => {
          console.warn('[Firestore chat sync]', err.message);
        },
      ),
    );

    const remPath = `users/${uid}/reminders`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'reminders'), where('ownerId', '==', uid), limit(30)),
        (snap) => {
          const items: ReminderItem[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || ''),
              time: String(data.time || '09:00'),
              date: String(data.date || ''),
              recurring:
                data.recurring === 'daily' ||
                data.recurring === 'weekdays' ||
                data.recurring === 'weekly'
                  ? data.recurring
                  : 'none',
              enabled: Boolean(data.enabled),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          setReminders(items);
        },
        (err) => {
          console.warn('[Firestore reminders sync]', err.message);
        },
      ),
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, isVerifiedSession, user?.displayName, user?.email]);

  // --- Real Auth Actions ---

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setPendingGoogleLink(null);
      setPendingEmailHint('');
      setSyncNotice('Signed in with Google.');
      window.setTimeout(() => setSyncNotice(''), 3000);
    } catch (err: unknown) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/account-exists-with-different-credential') {
        const pendingCred = GoogleAuthProvider.credentialFromError(err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]);
        const customEmail =
          typeof err === 'object' && err !== null && 'customData' in err
            ? String((err as { customData?: { email?: string } }).customData?.email || '')
            : '';
        if (pendingCred) setPendingGoogleLink(pendingCred);
        if (customEmail) setPendingEmailHint(customEmail);
        setAuthView('login');
        setAuthError(mapFirebaseAuthError(err));
      } else {
        setAuthError(mapFirebaseAuthError(err));
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      setAuthError('');
      setAuthNotice('');
      const cleanName = displayName.trim().slice(0, 60);
      if (!cleanName) {
        setAuthError('Please enter your name so we can greet you properly.');
        return false;
      }
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) {
        setAuthError(emailCheck.error);
        return false;
      }
      const pwCheck = validatePassword(password, true);
      if (!pwCheck.valid) {
        setAuthError(pwCheck.error);
        return false;
      }

      setAuthLoading(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, normalizeEmail(email), password);
        await updateFirebaseProfile(cred.user, { displayName: cleanName });
        await sendEmailVerification(cred.user, {
          url: window.location.origin,
          handleCodeInApp: false,
        });
        setUser(cred.user);
        setAuthNotice('We sent a verification link to your inbox. Confirm it to unlock your sanctuary.');
        setAuthView('verify');
        return true;
      } catch (err) {
        setAuthError(mapFirebaseAuthError(err));
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError('');
      setAuthNotice('');
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) {
        setAuthError(emailCheck.error);
        return false;
      }
      if (!password) {
        setAuthError('Please enter your password.');
        return false;
      }

      setAuthLoading(true);
      try {
        const cred = await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
        if (pendingGoogleLink) {
          await linkWithCredential(cred.user, pendingGoogleLink);
          setPendingGoogleLink(null);
          setPendingEmailHint('');
          setSyncNotice('Google is now linked to your account.');
          window.setTimeout(() => setSyncNotice(''), 3500);
        }
        if (!cred.user.emailVerified) {
          setAuthNotice('Please verify your email to finish unlocking your account.');
          setAuthView('verify');
        }
        return true;
      } catch (err) {
        setAuthError(mapFirebaseAuthError(err));
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [pendingGoogleLink],
  );

  const resendVerificationEmail = useCallback(async () => {
    setAuthError('');
    setAuthNotice('');
    const current = auth.currentUser;
    if (!current) {
      setAuthError('Please sign in first to resend the verification email.');
      return false;
    }
    setAuthLoading(true);
    try {
      await sendEmailVerification(current, {
        url: window.location.origin,
        handleCodeInApp: false,
      });
      setAuthNotice(`Verification email sent to ${current.email}. Check spam if it does not appear shortly.`);
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const checkEmailVerified = useCallback(async () => {
    setAuthError('');
    setAuthNotice('');
    const current = auth.currentUser;
    if (!current) {
      setAuthView('login');
      return false;
    }
    setAuthLoading(true);
    try {
      await current.reload();
      await current.getIdToken(true);
      if (current.emailVerified) {
        setUser(auth.currentUser);
        setAuthView('verified');
        return true;
      }
      setAuthNotice('Not verified yet. Open the link in your inbox, then check again.');
      return false;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError('');
    setAuthNotice('');
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setAuthError(emailCheck.error);
      return false;
    }
    setAuthLoading(true);
    try {
      await sendPasswordResetEmail(auth, normalizeEmail(email), {
        url: window.location.origin,
        handleCodeInApp: false,
      });
      setAuthNotice('If an account exists for that email, a password reset link is on its way.');
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const confirmReset = useCallback(
    async (newPassword: string) => {
      setAuthError('');
      setAuthNotice('');
      if (!resetCode) {
        setAuthError('No active reset link found. Request a new password reset email.');
        return false;
      }
      const pwCheck = validatePassword(newPassword, true);
      if (!pwCheck.valid) {
        setAuthError(pwCheck.error);
        return false;
      }
      setAuthLoading(true);
      try {
        await confirmPasswordReset(auth, resetCode, newPassword);
        setResetCode('');
        setResetEmail('');
        setAuthNotice('Your password has been updated. Sign in with your new password.');
        setAuthView('login');
        return true;
      } catch (err) {
        setAuthError(mapFirebaseAuthError(err));
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [resetCode],
  );

  const linkGoogleAccount = useCallback(async () => {
    setAuthError('');
    const current = auth.currentUser;
    if (!current) return false;
    setAuthLoading(true);
    try {
      await linkWithPopup(current, googleProvider);
      await current.reload();
      setUser(auth.currentUser);
      setSyncNotice('Google account linked successfully.');
      window.setTimeout(() => setSyncNotice(''), 3500);
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const linkEmailPasswordAccount = useCallback(async (password: string) => {
    setAuthError('');
    const current = auth.currentUser;
    if (!current || !current.email) return false;
    const pwCheck = validatePassword(password, true);
    if (!pwCheck.valid) {
      setAuthError(pwCheck.error);
      return false;
    }
    setAuthLoading(true);
    try {
      const cred = EmailAuthProvider.credential(current.email, password);
      await linkWithCredential(current, cred);
      await current.reload();
      setUser(auth.currentUser);
      setSyncNotice('Email & password linked to your account.');
      window.setTimeout(() => setSyncNotice(''), 3500);
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError('');
    try {
      await signOut(auth);
      setPendingGoogleLink(null);
      setPendingEmailHint('');
      setAuthView('login');
      setAuthNotice('Signed out safely.');
      setTasks([]);
      setDiaryEntries([]);
      setHabits([]);
      setCompanionMessages([]);
      companionMetaRef.current.clear();
      setReminders([]);
      setProfileLoaded(false);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    }
  }, []);

  const completeOnboarding = useCallback(
    async (data: OnboardingPayload) => {
      if (!uid) return;
      const cleanName = data.displayName.trim().slice(0, 60) || 'Sunshine';
      const purposes = (data.primaryPurposes && data.primaryPurposes.length > 0
        ? data.primaryPurposes
        : [data.primaryPurpose || 'Daily planning']
      ).slice(0, 10);
      const patch: Partial<UserProfile> = {
        displayName: cleanName,
        ...(data.experienceLevel ? { experienceLevel: data.experienceLevel.slice(0, 60) } : {}),
        primaryPurpose: purposes[0].slice(0, 80),
        primaryPurposes: purposes,
        routinePreference: data.routinePreference.slice(0, 80),
        ...(data.checkInStyle ? { checkInStyle: data.checkInStyle.slice(0, 60) } : {}),
        ...(data.preferredLanguage ? { preferredLanguage: data.preferredLanguage.slice(0, 40) } : {}),
        morningCheckInTime: data.morningCheckInTime || '09:00',
        eveningCheckInTime: data.eveningCheckInTime || '21:00',
        ...(data.companionVibe ? { companionVibe: data.companionVibe } : {}),
        remindersEnabled: data.remindersEnabled,
        onboardingCompleted: true,
      };
      setProfile((prev) => ({ ...prev, ...patch }));
      try {
        await updateDoc(doc(db, 'users', uid, 'profile', 'main'), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        setSyncNotice(`Welcome in, ${cleanName}. Your sanctuary is ready.`);
        window.setTimeout(() => setSyncNotice(''), 3500);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/profile/main`);
      }
    },
    [uid],
  );

  // --- Data Actions (Firestore-backed for verified owners) ---

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      setProfile((prev) => ({ ...prev, ...patch }));
      if (!uid || !isVerifiedSession) return;
      const cleanPatch: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
      if (typeof cleanPatch.displayName === 'string') cleanPatch.displayName = cleanPatch.displayName.slice(0, 60);
      if (typeof cleanPatch.companionName === 'string') cleanPatch.companionName = cleanPatch.companionName.slice(0, 40);
      if (typeof cleanPatch.dailyIntention === 'string') cleanPatch.dailyIntention = cleanPatch.dailyIntention.slice(0, 280);
      if (typeof cleanPatch.primaryPurpose === 'string') cleanPatch.primaryPurpose = cleanPatch.primaryPurpose.slice(0, 80);
      if (typeof cleanPatch.routinePreference === 'string') cleanPatch.routinePreference = cleanPatch.routinePreference.slice(0, 80);
      try {
        await updateDoc(doc(db, 'users', uid, 'profile', 'main'), cleanPatch);
      } catch (err) {
        // Non-fatal if rules haven't been republished yet for newly added optional tour fields
        const keys = Object.keys(patch);
        if (keys.length > 0 && keys.every((k) => k === 'tourSeenPages' || k === 'walkthroughVersionSeen')) {
          console.warn('[Firestore tour sync deferred]', err instanceof Error ? err.message : String(err));
          return;
        }
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/profile/main`);
      }
    },
    [uid, isVerifiedSession],
  );

  const saveTask = useCallback(
    async (payload: TaskFormPayload, editId?: string) => {
      if (!uid || !isVerifiedSession) return;
      const nowIso = new Date().toISOString();
      if (editId) {
        setTasks((prev) =>
          prev.map((t) => (t.id === editId ? { ...t, ...payload, updatedAt: nowIso } : t)),
        );
        try {
          await updateDoc(doc(db, 'users', uid, 'tasks', editId), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/tasks/${editId}`);
        }
        if (payload.dueDate && payload.dueTime) {
          void scheduleTaskPush({
            taskId: editId,
            title: payload.title,
            dueDate: payload.dueDate,
            dueTime: payload.dueTime,
          });
        } else {
          void cancelTaskPush(editId);
        }
        return;
      }

      const id = makeId('task');
      const newTask: TaskItem = {
        id,
        ...payload,
        completed: false,
        completedAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setTasks((prev) => [newTask, ...prev]);
      try {
        await setDoc(doc(db, 'users', uid, 'tasks', id), {
          ownerId: uid,
          ...payload,
          completed: false,
          completedAt: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/tasks/${id}`);
      }
      if (payload.dueDate && payload.dueTime) {
        void scheduleTaskPush({
          taskId: id,
          title: payload.title,
          dueDate: payload.dueDate,
          dueTime: payload.dueTime,
        });
      }
    },
    [uid, isVerifiedSession],
  );

  const toggleTask = useCallback(
    async (taskId: string) => {
      if (!uid || !isVerifiedSession) return;
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const nextCompleted = !target.completed;
      const nowIso = new Date().toISOString();
      const completedAt = nextCompleted ? nowIso : '';

      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, completed: nextCompleted, completedAt, updatedAt: nowIso } : t,
        ),
      );
      try {
        await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
          completed: nextCompleted,
          completedAt,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/tasks/${taskId}`);
      }

      if (nextCompleted) {
        void cancelTaskPush(taskId);
      } else if (target.dueDate && target.dueTime) {
        void scheduleTaskPush({
          taskId,
          title: target.title,
          dueDate: target.dueDate,
          dueTime: target.dueTime,
        });
      }

      if (nextCompleted && target.recurring !== 'none' && target.dueDate) {
        const delta = target.recurring === 'daily' ? 1 : target.recurring === 'weekly' ? 7 : 30;
        const nextDue = addDaysISO(target.dueDate, delta);
        await saveTask({
          title: target.title,
          notes: target.notes,
          priority: target.priority,
          category: target.category,
          dueDate: nextDue,
          dueTime: target.dueTime,
          recurring: target.recurring,
        });
      }
    },
    [tasks, uid, isVerifiedSession, saveTask],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!uid || !isVerifiedSession) return;
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      void cancelTaskPush(taskId);
      try {
        await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/tasks/${taskId}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const saveDiaryEntry = useCallback(
    async (
      payload: Omit<DiaryEntry, 'id' | 'createdAt' | 'updatedAt'>,
      editId?: string,
    ) => {
      if (!uid || !isVerifiedSession) return;
      const nowIso = new Date().toISOString();
      if (editId) {
        setDiaryEntries((prev) =>
          prev.map((e) => (e.id === editId ? { ...e, ...payload, updatedAt: nowIso } : e)),
        );
        try {
          await updateDoc(doc(db, 'users', uid, 'diaryEntries', editId), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/diaryEntries/${editId}`);
        }
        return;
      }

      const id = makeId('diary');
      const entry: DiaryEntry = {
        id,
        ...payload,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setDiaryEntries((prev) => [entry, ...prev]);
      try {
        await setDoc(doc(db, 'users', uid, 'diaryEntries', id), {
          ownerId: uid,
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/diaryEntries/${id}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const deleteDiaryEntry = useCallback(
    async (entryId: string) => {
      if (!uid || !isVerifiedSession) return;
      setDiaryEntries((prev) => prev.filter((e) => e.id !== entryId));
      try {
        await deleteDoc(doc(db, 'users', uid, 'diaryEntries', entryId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/diaryEntries/${entryId}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const addHabit = useCallback(
    async (name: string, category = 'Wellness') => {
      if (!uid || !isVerifiedSession) return;
      const cleanName = name.trim().slice(0, 100);
      if (!cleanName) return;
      const id = makeId('habit');
      const nowIso = new Date().toISOString();
      const item: HabitItem = {
        id,
        name: cleanName,
        category: category.slice(0, 40),
        completedDates: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setHabits((prev) => [item, ...prev]);
      try {
        await setDoc(doc(db, 'users', uid, 'habits', id), {
          ownerId: uid,
          name: cleanName,
          category: category.slice(0, 40),
          completedDates: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/habits/${id}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const toggleHabitToday = useCallback(
    async (habitId: string, dateIso: string = todayISO()) => {
      if (!uid || !isVerifiedSession) return;
      const target = habits.find((h) => h.id === habitId);
      if (!target) return;
      const exists = target.completedDates.includes(dateIso);
      const nextDates = exists
        ? target.completedDates.filter((d) => d !== dateIso)
        : [...target.completedDates, dateIso].slice(-120);
      const nowIso = new Date().toISOString();
      setHabits((prev) =>
        prev.map((h) =>
          h.id === habitId ? { ...h, completedDates: nextDates, updatedAt: nowIso } : h,
        ),
      );
      try {
        await updateDoc(doc(db, 'users', uid, 'habits', habitId), {
          completedDates: nextDates,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/habits/${habitId}`);
      }
    },
    [habits, uid, isVerifiedSession],
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      if (!uid || !isVerifiedSession) return;
      setHabits((prev) => prev.filter((h) => h.id !== habitId));
      try {
        await deleteDoc(doc(db, 'users', uid, 'habits', habitId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/habits/${habitId}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const addMemory = useCallback((imageDataUrl: string, caption: string) => {
    const item: MemoryItem = {
      id: makeId('mem'),
      imageDataUrl,
      caption: caption.trim().slice(0, 140),
      date: todayISO(),
      rotation: Math.round((Math.random() - 0.5) * 6 * 10) / 10,
    };
    setMemories((prev) => [item, ...prev]);
  }, []);

  const deleteMemory = useCallback((id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const appendCompanionMessage = useCallback(
    async (msg: CompanionMessage) => {
      if (!uid || !isVerifiedSession) return;
      // Preserve rich client metadata (suggestedTasks, suggestedCompletions, voice audio) across Firestore snapshots
      companionMetaRef.current.set(msg.id, {
        createdAt: msg.createdAt,
        ...(msg.suggestedTasks ? { suggestedTasks: msg.suggestedTasks } : {}),
        ...(msg.suggestedCompletions ? { suggestedCompletions: msg.suggestedCompletions } : {}),
        ...(msg.sharedDiaryTitle ? { sharedDiaryTitle: msg.sharedDiaryTitle } : {}),
        ...(msg.audioUrl ? { audioUrl: msg.audioUrl } : {}),
        ...(msg.audioDurationSec !== undefined ? { audioDurationSec: msg.audioDurationSec } : {}),
        ...(msg.isVoiceNote ? { isVoiceNote: msg.isVoiceNote } : {}),
      });
      setCompanionMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      // Respect user's "Store previous chats" preference
      if (profile.storeChatHistory === false) return;
      try {
        await setDoc(doc(db, 'users', uid, 'companionMessages', msg.id), {
          ownerId: uid,
          role: msg.role,
          text: msg.text.slice(0, 6000),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('[Firestore chat save]', err instanceof Error ? err.message : String(err));
      }
    },
    [uid, isVerifiedSession, profile.storeChatHistory],
  );

  const updateSuggestedTaskStatus = useCallback(
    (messageId: string, index: number, status: 'added' | 'dismissed') => {
      const existingMeta = companionMetaRef.current.get(messageId);
      if (existingMeta?.suggestedTasks) {
        companionMetaRef.current.set(messageId, {
          ...existingMeta,
          suggestedTasks: existingMeta.suggestedTasks.map((st, idx) =>
            idx === index ? { ...st, status } : st,
          ),
        });
      }
      setCompanionMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.suggestedTasks) return m;
          return {
            ...m,
            suggestedTasks: m.suggestedTasks.map((st, idx) =>
              idx === index ? { ...st, status } : st,
            ),
          };
        }),
      );
    },
    [],
  );

  const updateSuggestedCompletionStatus = useCallback(
    (messageId: string, index: number, status: 'done' | 'dismissed') => {
      const existingMeta = companionMetaRef.current.get(messageId);
      if (existingMeta?.suggestedCompletions) {
        companionMetaRef.current.set(messageId, {
          ...existingMeta,
          suggestedCompletions: existingMeta.suggestedCompletions.map((sc, idx) =>
            idx === index ? { ...sc, status } : sc,
          ),
        });
      }
      setCompanionMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.suggestedCompletions) return m;
          return {
            ...m,
            suggestedCompletions: m.suggestedCompletions.map((sc, idx) =>
              idx === index ? { ...sc, status } : sc,
            ),
          };
        }),
      );
    },
    [],
  );

  const clearCompanionHistory = useCallback(async () => {
    if (!uid || !isVerifiedSession) return;
    const ids = companionMessages.map((m) => m.id);
    setCompanionMessages([]);
    companionMetaRef.current.clear();
    for (const id of ids) {
      try {
        await deleteDoc(doc(db, 'users', uid, 'companionMessages', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/companionMessages/${id}`);
      }
    }
  }, [companionMessages, uid, isVerifiedSession]);

  const addReminder = useCallback(
    async (title: string, time: string, recurring: ReminderItem['recurring'], date = '') => {
      if (!uid || !isVerifiedSession) return;
      const cleanTitle = title.trim().slice(0, 120);
      if (!cleanTitle) return;
      const id = makeId('rem');
      const nowIso = new Date().toISOString();
      const item: ReminderItem = {
        id,
        title: cleanTitle,
        time: time || '09:00',
        date,
        recurring,
        enabled: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setReminders((prev) => [item, ...prev]);
      try {
        await setDoc(doc(db, 'users', uid, 'reminders', id), {
          ownerId: uid,
          title: cleanTitle,
          time: time || '09:00',
          date,
          recurring,
          enabled: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/reminders/${id}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const toggleReminder = useCallback(
    async (id: string) => {
      if (!uid || !isVerifiedSession) return;
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      const nextEnabled = !target.enabled;
      const nowIso = new Date().toISOString();
      setReminders((prev) =>
        prev.map((r) => (r.id === id ? { ...r, enabled: nextEnabled, updatedAt: nowIso } : r)),
      );
      try {
        await updateDoc(doc(db, 'users', uid, 'reminders', id), {
          enabled: nextEnabled,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/reminders/${id}`);
      }
    },
    [reminders, uid, isVerifiedSession],
  );

  const deleteReminder = useCallback(
    async (id: string) => {
      if (!uid || !isVerifiedSession) return;
      setReminders((prev) => prev.filter((r) => r.id !== id));
      try {
        await deleteDoc(doc(db, 'users', uid, 'reminders', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/reminders/${id}`);
      }
    },
    [uid, isVerifiedSession],
  );

  const showSystemNotification = useCallback(async (title: string, body: string, tag: string) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission !== 'granted') return false;
    const options: NotificationOptions = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      data: { url: '/' },
    };
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return true;
        }
      }
      new Notification(title, options);
      return true;
    } catch {
      return false;
    }
  }, []);

  const refreshNotificationPermission = useCallback(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      await updateProfile({ remindersEnabled: true });
      await showSystemNotification(
        'The Book notifications are on',
        'Your reminders will appear right here in your notification bar.',
        'the-book-welcome',
      );
    }
  }, [updateProfile, showSystemNotification]);

  const sendTestNotification = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return { ok: false, message: 'This browser does not support system notifications.' };
    }
    let perm = Notification.permission;
    if (perm !== 'granted') {
      perm = await Notification.requestPermission();
      setNotificationPermission(perm);
    }
    if (perm !== 'granted') {
      return { ok: false, message: 'Notifications are blocked. Allow them in browser or site settings.' };
    }
    const shown = await showSystemNotification(
      'The Book · Gentle check-in',
      'System notifications are working! You will see scheduled reminders here.',
      `the-book-test-${Date.now()}`,
    );
    return shown
      ? { ok: true, message: 'Test notification sent to your device notification bar.' }
      : { ok: false, message: 'Could not display the notification in this browser context.' };
  }, [showSystemNotification]);

  // Track whether real Web Push is active for tasks; keep local tab-open timer strictly as fallback
  const [webPushActive, setWebPushActive] = useState(false);
  useEffect(() => {
    if (!uid || !isVerifiedSession) {
      setWebPushActive(false);
      return;
    }
    let cancelled = false;
    void getTaskPushStatus()
      .then((s) => {
        if (!cancelled) setWebPushActive(s.configured && s.subscribedOnThisDevice);
      })
      .catch(() => {
        if (!cancelled) setWebPushActive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, isVerifiedSession, notificationPermission]);

  useEffect(() => {
    if (webPushActive || notificationPermission !== 'granted') return;
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = todayISO(now);
      tasks.forEach((task) => {
        if (task.completed || !task.dueDate || !task.dueTime) return;
        if (task.dueDate !== today || task.dueTime !== hhmm) return;
        const key = `task-${task.id}-${today}-${hhmm}`;
        if (lastFiredRef.current.has(key)) return;
        lastFiredRef.current.add(key);
        void showSystemNotification(
          task.title,
          `Due at ${task.dueTime} · Tap to open Tasks`,
          `thebook-task-${task.id}`,
        );
      });
    };
    const timer = window.setInterval(check, 25000);
    check();
    return () => window.clearInterval(timer);
  }, [webPushActive, notificationPermission, tasks, showSystemNotification]);

  const notifications = useMemo<InAppNotification[]>(() => {
    const today = todayISO();
    const list: InAppNotification[] = [];

    const overdue = tasks.filter((t) => !t.completed && t.dueDate && t.dueDate < today);
    overdue.forEach((t) => {
      list.push({
        id: `overdue-${t.id}`,
        title: `Carried over: ${t.title}`,
        body: `Scheduled for ${t.dueDate}. Return to it whenever you're ready.`,
        kind: 'deadline',
        timestamp: t.dueDate,
        read: readNotificationIds.includes(`overdue-${t.id}`),
      });
    });

    const dueToday = tasks.filter((t) => !t.completed && t.dueDate === today);
    dueToday.slice(0, 4).forEach((t) => {
      list.push({
        id: `today-${t.id}`,
        title: t.title,
        body: t.dueTime ? `Due today at ${t.dueTime}.` : 'On your list for today.',
        kind: 'deadline',
        timestamp: t.dueTime || 'Today',
        read: readNotificationIds.includes(`today-${t.id}`),
      });
    });

    reminders
      .filter((r) => r.enabled)
      .forEach((r) => {
        list.push({
          id: `rem-${r.id}`,
          title: r.title,
          body: `${r.time} · ${r.recurring === 'none' ? r.date || 'One time' : r.recurring}`,
          kind: 'reminder',
          timestamp: r.time,
          read: readNotificationIds.includes(`rem-${r.id}`),
        });
      });

    return list;
  }, [tasks, reminders, readNotificationIds]);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotificationIds(notifications.map((n) => n.id));
  }, [notifications]);

  return {
    user,
    authReady,
    isVerifiedSession,
    profileLoaded,
    authView,
    authLoading,
    authError,
    authNotice,
    resetEmail,
    hasResetCode: Boolean(resetCode),
    pendingGoogleLink: Boolean(pendingGoogleLink),
    pendingEmailHint,
    navigateAuth,
    clearFeedback,
    syncNotice,
    profile,
    tasks,
    diaryEntries,
    habits,
    companionMessages,
    reminders,
    memories,
    notifications,
    notificationPermission,
    signInWithGoogle,
    registerWithEmail,
    signInWithEmail,
    resendVerificationEmail,
    checkEmailVerified,
    sendPasswordReset,
    confirmReset,
    linkGoogleAccount,
    linkEmailPasswordAccount,
    completeOnboarding,
    signOutUser,
    updateProfile,
    saveTask,
    toggleTask,
    deleteTask,
    saveDiaryEntry,
    deleteDiaryEntry,
    addHabit,
    toggleHabitToday,
    deleteHabit,
    addMemory,
    deleteMemory,
    appendCompanionMessage,
    updateSuggestedTaskStatus,
    updateSuggestedCompletionStatus,
    clearCompanionHistory,
    addReminder,
    toggleReminder,
    deleteReminder,
    refreshNotificationPermission,
    requestNotificationPermission,
    sendTestNotification,
    markAllNotificationsRead,
  };
}
