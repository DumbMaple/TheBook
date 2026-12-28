export type NavSection =
  | 'home'
  | 'tasks'
  | 'diary'
  | 'companion'
  | 'calendar'
  | 'screentime'
  | 'spotify'
  | 'strava'
  | 'insights'
  | 'settings';

export type ThemeMode = 'light' | 'dark';

export type Priority = 'low' | 'medium' | 'high';

export type RecurringRule = 'none' | 'daily' | 'weekly' | 'monthly';

export type ReminderRecurring = 'none' | 'daily' | 'weekdays' | 'weekly';

export type CompanionVibe = 'gentle' | 'coach' | 'calm';

export type MoodName =
  | 'Happy'
  | 'Fantastic'
  | 'Calm'
  | 'Romantic'
  | 'Normal'
  | 'Stressed'
  | 'Tired'
  | 'Lonely'
  | 'Down'
  | 'Angry'
  | 'Excited'
  | 'Anxious'
  | 'Sad'
  | 'Motivated'
  | 'Neutral';

export interface TaskItem {
  id: string;
  title: string;
  notes: string;
  completed: boolean;
  priority: Priority;
  category: string;
  dueDate: string; // YYYY-MM-DD or ''
  dueTime: string; // HH:MM or ''
  recurring: RecurringRule;
  completedAt: string; // ISO string or ''
  createdAt: string;
  updatedAt: string;
}

export interface DiaryEntry {
  id: string;
  title: string;
  body: string;
  mode: 'quick' | 'deep';
  mood: MoodName;
  tags: string[];
  entryDate: string; // YYYY-MM-DD
  entryTime: string; // HH:MM
  createdAt: string;
  updatedAt: string;
}

export interface MemoryItem {
  id: string;
  imageDataUrl: string;
  caption: string;
  date: string; // YYYY-MM-DD
  rotation: number;
}

export interface HabitItem {
  id: string;
  name: string;
  category: string;
  completedDates: string[]; // YYYY-MM-DD[]
  createdAt: string;
  updatedAt: string;
}

export interface SuggestedTask {
  title: string;
  dueDate?: string;
  dueTime?: string;
  priority: Priority;
  category: string;
  notes?: string;
  status?: 'pending' | 'added' | 'dismissed';
}

export interface SuggestedCompletion {
  taskId: string;
  title: string;
  status?: 'pending' | 'done' | 'dismissed';
}

export interface CompanionMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  suggestedTasks?: SuggestedTask[];
  suggestedCompletions?: SuggestedCompletion[];
  sharedDiaryTitle?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  isVoiceNote?: boolean;
}

export interface ReminderItem {
  id: string;
  title: string;
  time: string; // HH:MM
  date: string; // YYYY-MM-DD or ''
  recurring: ReminderRecurring;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AuthViewMode =
  | 'login'
  | 'signup'
  | 'verify'
  | 'forgot'
  | 'reset'
  | 'verified';

export type PrimaryPurpose =
  | 'Daily planning'
  | 'Private journaling'
  | 'Habit building'
  | 'Mood tracking'
  | 'Calm focus';

export type RoutinePreference =
  | 'Early bird'
  | 'Steady daytime'
  | 'Night owl'
  | 'Flexible flow';

export type MiloAvatarStyle = 'boy' | 'girl';

export interface UserProfile {
  displayName: string;
  theme: ThemeMode;
  companionName: string;
  companionVibe?: CompanionVibe;
  miloAvatar?: MiloAvatarStyle;
  rememberChats?: boolean;
  storeChatHistory?: boolean;
  dailyIntention: string;
  dailyIntentionDate: string;
  remindersEnabled: boolean;
  morningCheckInTime: string;
  eveningCheckInTime: string;
  customCategories: string[];
  onboardingCompleted?: boolean;
  experienceLevel?: string;
  primaryPurpose?: string;
  primaryPurposes?: string[];
  routinePreference?: string;
  checkInStyle?: string;
  preferredLanguage?: string;
  tutorialVersionSeen?: number;
  walkthroughVersionSeen?: number;
  tourSeenPages?: Record<string, number>;
}

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  kind: 'deadline' | 'reminder' | 'checkin';
  timestamp: string;
  read: boolean;
}

export type IntegrationProvider = 'spotify' | 'strava' | 'screentime';

export type ConnectionStatus = 'connected' | 'disconnected' | 'error' | 'expired';

export interface SpotifyTrack {
  id: string;
  name: string;
  artist: string;
  album: string;
  playedAt: string;
  url: string;
  durationMs: number;
  imageUrl?: string;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  trackCount?: number | null;
  url: string;
  owner: string;
}

export interface SpotifySummary {
  accountName: string;
  recentTracks: SpotifyTrack[];
  playlists: SpotifyPlaylist[];
  totalRecentMinutes: number;
  topArtist: string;
  topArtists?: Array<{ name: string; count: number }>;
  genres?: string[];
  partialAccessNote?: string;
}

export interface SpotifyAlarm {
  id: string;
  time: string; // HH:mm
  label?: string;
  repeat?: 'once' | 'daily' | 'weekdays';
  trackId: string;
  trackName: string;
  artist: string;
  imageUrl?: string;
  trackUrl: string;
  enabled: boolean;
  lastTriggeredDate?: string;
  createdAt: string;
}

export interface ZenSession {
  id: string;
  topic: string;
  targetMinutes?: number;
  durationSeconds: number;
  date: string; // YYYY-MM-DD
  completed: boolean;
  createdAt: string;
}

export interface StravaActivity {
  id: string;
  name: string;
  type: string;
  distanceMeters: number;
  movingTimeSeconds: number;
  startDate: string;
  elevationGainMeters?: number;
}

export interface StravaSummary {
  athleteName: string;
  recentActivities: StravaActivity[];
  weeklyActivityCount: number;
  weeklyDistanceKm: number;
  weeklyDurationMinutes: number;
  weeklyTypes: Record<string, number>;
}

export interface ScreenTimeAppEntry {
  appName: string;
  minutes: number;
  category: string;
}

export interface ScreenTimeLog {
  id: string; // YYYY-MM-DD
  date: string; // YYYY-MM-DD
  totalMinutes: number;
  screenFreeMinutes: number;
  source: 'manual' | 'browser-session' | 'android-companion' | 'ios-companion';
  apps: ScreenTimeAppEntry[];
  updatedAt: string;
}

export interface ConnectedAppRecord {
  id: IntegrationProvider;
  provider: IntegrationProvider;
  status: ConnectionStatus;
  accountLabel: string;
  scopes: string[];
  lastSyncAt: string;
  errorMessage: string;
  retainDataOnDisconnect: boolean;
  spotifySummary?: SpotifySummary | null;
  stravaSummary?: StravaSummary | null;
  updatedAt: string;
}

export interface IntegrationConfigStatus {
  spotifyConfigured: boolean;
  stravaConfigured: boolean;
  callbackUrl: string;
}

