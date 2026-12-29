import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  Check,
  Lock,
  Menu,
  Mic,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CompanionMessage,
  DiaryEntry,
  MiloAvatarStyle,
  SuggestedCompletion,
  SuggestedTask,
  TaskItem,
  UserProfile,
} from '../types';
import type { TaskFormPayload } from './TaskModal';
import { formatShortDate, todayISO } from '../utils/planner';
import { format12HourLabel, normalizeDueTime } from '../utils/time';
import { MiloAvatar, readMiloAvatar, saveMiloAvatar } from './MiloAvatar';
import { VoiceRecorder, type RecordedAudio } from './VoiceRecorder';
import { getAuthHeaders } from '../lib/firebase';

const PRIORITY_DOT: Record<SuggestedTask['priority'], string> = {
  high: 'bg-[#c45c52] dark:bg-[#d9786f]',
  medium: 'bg-[var(--accent-sage)]',
  low: 'bg-[#4f8a6b] dark:bg-[#6cb08c]',
};

const SUGGESTED_PROMPTS = [
  'What should I focus on today?',
  'Check in with me gently.',
];

async function safeParseJson<T>(res: Response): Promise<{ ok: boolean; data: T | null; error?: string }> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return {
      ok: false,
      data: null,
      error: 'The server returned an unexpected response. Please make sure the backend is running.',
    };
  }
  try {
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, data: null, error: 'Could not read server response.' };
  }
}

export function FloatingCompanion({
  open,
  hidden = false,
  onOpen,
  onClose,
  profile,
  tasks,
  messages,
  sharedDiaryEntry,
  connectedContext = '',
  onClearSharedDiary,
  onUpdateProfile,
  onAppendMessage,
  onUpdateSuggestedStatus,
  onUpdateCompletionStatus,
  onClearHistory,
  onConfirmAddTask,
  onMarkTaskDone,
}: {
  open: boolean;
  hidden?: boolean;
  onOpen: () => void;
  onClose: () => void;
  profile: UserProfile;
  tasks: TaskItem[];
  messages: CompanionMessage[];
  sharedDiaryEntry: DiaryEntry | null;
  connectedContext?: string;
  onClearSharedDiary: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onAppendMessage: (msg: CompanionMessage) => void;
  onUpdateSuggestedStatus: (messageId: string, idx: number, status: 'added' | 'dismissed') => void;
  onUpdateCompletionStatus: (messageId: string, idx: number, status: 'done' | 'dismissed') => void;
  onClearHistory: () => void;
  onConfirmAddTask: (payload: TaskFormPayload) => void;
  onMarkTaskDone: (taskId: string) => void;
}) {
  const companionName = profile.companionName || 'Milo';
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [personaName, setPersonaName] = useState(companionName);
  const [avatarStyle, setAvatarStyle] = useState<MiloAvatarStyle>(
    profile.miloAvatar || readMiloAvatar(),
  );
  const [personaSaved, setPersonaSaved] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [voiceSending, setVoiceSending] = useState(false);
  const [localAudioUrls, setLocalAudioUrls] = useState<Record<string, string>>({});
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const rememberChats = profile.rememberChats !== false;
  const storeChatHistory = profile.storeChatHistory !== false;

  useEffect(() => {
    setPersonaName(companionName);
    if (profile.miloAvatar) {
      setAvatarStyle(profile.miloAvatar);
      saveMiloAvatar(profile.miloAvatar);
    }
  }, [companionName, profile.miloAvatar]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      Object.values(localAudioUrls).forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 120);
    }
  }, [open, messages.length, loading, streamingText]);

  useEffect(() => {
    if (!open && !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, drawerOpen, onClose]);

  const onboardingCtx = {
    experienceLevel: profile.experienceLevel,
    primaryPurposes: profile.primaryPurposes || (profile.primaryPurpose ? [profile.primaryPurpose] : []),
    routinePreference: profile.routinePreference,
    checkInStyle: profile.checkInStyle,
    preferredLanguage: profile.preferredLanguage,
  };

  const nowLocal = new Date();
  const localTime = `${String(nowLocal.getHours()).padStart(2, '0')}:${String(nowLocal.getMinutes()).padStart(2, '0')}`;

  const compactTasks = tasks.slice(0, 25).map((t) => ({
    id: t.id,
    title: t.title,
    completed: t.completed,
    priority: t.priority,
    dueDate: t.dueDate,
    dueTime: t.dueTime,
    category: t.category,
  }));

  const handleAvatarChange = (next: MiloAvatarStyle) => {
    setAvatarStyle(next);
    saveMiloAvatar(next);
    onUpdateProfile({ miloAvatar: next });
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = personaName.trim() || 'Milo';
    onUpdateProfile({ companionName: clean.slice(0, 40) });
    setPersonaSaved(true);
    window.setTimeout(() => setPersonaSaved(false), 2000);
  };

  const handleSendVoiceNote = async (audio: RecordedAudio) => {
    if (loading || voiceSending || inFlightRef.current) return;
    inFlightRef.current = true;
    setVoiceSending(true);
    setLoading(true);
    setError('');
    setShowVoiceRecorder(false);

    const msgId = `msg-u-${Date.now().toString(36)}`;
    const playbackUrl = URL.createObjectURL(audio.blob);
    setLocalAudioUrls((prev) => ({ ...prev, [msgId]: playbackUrl }));

    const userMsg: CompanionMessage = {
      id: msgId,
      role: 'user',
      text: `🎤 Voice note (${Math.max(1, Math.round(audio.durationSec))}s)`,
      createdAt: new Date().toISOString(),
      audioUrl: playbackUrl,
      audioDurationSec: audio.durationSec,
      isVoiceNote: true,
    };
    onAppendMessage(userMsg);

    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          const comma = res.indexOf(',');
          resolve(comma >= 0 ? res.slice(comma + 1) : res);
        };
        reader.onerror = () => reject(new Error('Could not read audio clip.'));
        reader.readAsDataURL(audio.blob);
      });

      const headers = await getAuthHeaders();
      const res = await fetch('/api/companion/voice', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: audio.mimeType,
          companionName,
          onboarding: onboardingCtx,
          userName: profile.displayName,
          today: todayISO(),
          localTime,
          tasks: compactTasks,
          connectedContext,
        }),
      });

      const parsed = await safeParseJson<{
        reply?: string;
        suggestedTasks?: SuggestedTask[];
        suggestedCompletions?: SuggestedCompletion[];
        error?: string;
      }>(res);

      if (!parsed.ok || !parsed.data) {
        throw new Error(parsed.error || `Could not reach ${companionName}.`);
      }
      if (!res.ok) {
        throw new Error(parsed.data.error || `Could not send voice note to ${companionName}.`);
      }

      onAppendMessage({
        id: `msg-a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: (parsed.data.reply || 'I heard you — right here with you.').trim(),
        createdAt: new Date().toISOString(),
        suggestedTasks: (parsed.data.suggestedTasks || []).map((st) => ({
          ...st,
          dueTime: normalizeDueTime(st.dueTime),
          status: 'pending',
        })),
        suggestedCompletions: (parsed.data.suggestedCompletions || []).map((sc) => ({
          ...sc,
          status: 'pending',
        })),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError(`${companionName} took too long to reply. Please try again.`);
      } else {
        setError(err instanceof Error ? err.message : 'Voice note could not be sent.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      abortRef.current = null;
      inFlightRef.current = false;
      setVoiceSending(false);
      setLoading(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading || inFlightRef.current) return;

    inFlightRef.current = true;
    setError('');
    setInput('');
    setStreamingText('');
    setShowVoiceRecorder(false);

    const userMsg: CompanionMessage = {
      id: `msg-u-${Date.now().toString(36)}`,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
      ...(sharedDiaryEntry ? { sharedDiaryTitle: sharedDiaryEntry.title } : {}),
    };
    onAppendMessage(userMsg);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 20000);

    const payload = {
      message: text,
      companionName,
      onboarding: onboardingCtx,
      rememberChats,
      userName: profile.displayName,
      today: todayISO(),
      localTime,
      tasks: compactTasks,
      connectedContext,
      sharedDiaryEntry: sharedDiaryEntry
        ? {
            title: sharedDiaryEntry.title,
            mood: sharedDiaryEntry.mood,
            entryDate: sharedDiaryEntry.entryDate,
            body: sharedDiaryEntry.body,
          }
        : null,
      history: rememberChats
        ? messages.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 300) }))
        : [],
    };

    try {
      const headers = await getAuthHeaders();
      const streamRes = await fetch('/api/companion/chat/stream', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      const ct = streamRes.headers.get('content-type') || '';
      let finalReply = '';
      let finalTasks: SuggestedTask[] = [];
      let finalCompletions: SuggestedCompletion[] = [];

      if (streamRes.ok && ct.includes('text/event-stream') && streamRes.body) {
        const reader = streamRes.body.getReader();
        const decoder = new TextDecoder();
        let rawBuf = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          rawBuf += decoder.decode(value, { stream: true });
          const frames = rawBuf.split('\n\n');
          rawBuf = frames.pop() || '';
          for (const frame of frames) {
            const line = frame.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const ev = JSON.parse(jsonStr) as {
                type?: string;
                text?: string;
                error?: string;
                suggestedTasks?: SuggestedTask[];
                suggestedCompletions?: SuggestedCompletion[];
              };
              if (ev.type === 'delta' && ev.text) {
                finalReply += ev.text;
                setStreamingText(finalReply);
              } else if (ev.type === 'tasks') {
                finalTasks = (ev.suggestedTasks || []).map((st) => ({
                  ...st,
                  dueTime: normalizeDueTime(st.dueTime),
                  status: 'pending',
                }));
                finalCompletions = (ev.suggestedCompletions || []).map((sc) => ({
                  ...sc,
                  status: 'pending',
                }));
              } else if (ev.type === 'error') {
                throw new Error(ev.error || `Could not reach ${companionName}.`);
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message.includes('Could not reach')) {
                throw parseErr;
              }
            }
          }
        }
      } else {
        const res = await fetch('/api/companion/chat', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify(payload),
        });
        const parsed = await safeParseJson<{
          reply?: string;
          suggestedTasks?: SuggestedTask[];
          suggestedCompletions?: SuggestedCompletion[];
          error?: string;
        }>(res);
        if (!parsed.ok || !parsed.data) {
          throw new Error(parsed.error || `Could not reach ${companionName}.`);
        }
        if (!res.ok) throw new Error(parsed.data.error || `Could not reach ${companionName}.`);
        finalReply = parsed.data.reply || '';
        finalTasks = (parsed.data.suggestedTasks || []).map((st) => ({
          ...st,
          dueTime: normalizeDueTime(st.dueTime),
          status: 'pending',
        }));
        finalCompletions = (parsed.data.suggestedCompletions || []).map((sc) => ({
          ...sc,
          status: 'pending',
        }));
      }

      setStreamingText('');
      onAppendMessage({
        id: `msg-a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: finalReply.trim() || 'Right here with you — one gentle step at a time.',
        createdAt: new Date().toISOString(),
        suggestedTasks: finalTasks,
        suggestedCompletions: finalCompletions,
      });
      if (sharedDiaryEntry) onClearSharedDiary();
    } catch (err) {
      setStreamingText('');
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError(`${companionName} took too long to reply. Please try again.`);
      } else {
        setError(err instanceof Error ? err.message : `Could not reach ${companionName}.`);
      }
    } finally {
      window.clearTimeout(timeoutId);
      abortRef.current = null;
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  if (typeof document === 'undefined' || hidden) return null;

  return createPortal(
    <>
      {/* Global floating animated companion avatar button */}
      {!open && (
        <button
          type="button"
          data-tour="home-companion"
          onClick={onOpen}
          aria-label={`Open ${companionName} chat`}
          className="milo-float-btn fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:right-6 md:bottom-6 z-40 group flex h-14 w-14 items-center justify-center rounded-full border border-[var(--accent-sage)]/55 bg-[var(--bg-paper-solid)] shadow-xl transition-transform hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-sage)]"
        >
          <span
            aria-hidden="true"
            className="milo-breath-ring pointer-events-none absolute -inset-1 rounded-full border border-[var(--accent-sage)]/40"
          />
          <span className="h-12 w-12 overflow-hidden rounded-full">
            <MiloAvatar style={avatarStyle} className="h-12 w-12" />
          </span>
        </button>
      )}

      {/* Portaled chat sheet (full-screen on mobile, sleek floating drawer on desktop) */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="companion-panel-wrap"
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={`${companionName} chat`}
            className="fixed inset-0 md:inset-auto md:right-6 md:bottom-6 z-[70] flex h-[100dvh] md:h-[580px] md:max-h-[82vh] md:w-[390px] flex-col overflow-hidden bg-[var(--bg-paper-solid)] md:rounded-3xl md:border md:border-[var(--border-hairline)] shadow-2xl pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] md:pt-0 md:pb-0"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3 bg-[var(--bg-paper-solid)] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[var(--border-hairline)]">
                  <MiloAvatar style={avatarStyle} className="h-9 w-9" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)] leading-tight">
                    {companionName}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {loading ? 'Typing...' : !storeChatHistory ? 'Session only' : 'Here for you'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label={`Open ${companionName} settings`}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-paper)]"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={`Close ${companionName} chat`}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-paper)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Shared diary indicator */}
            {sharedDiaryEntry && (
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--accent-olive-soft)] px-4 py-2 text-xs text-[var(--accent-sage)] shrink-0">
                <span className="truncate">Shared diary: {sharedDiaryEntry.title}</span>
                <button type="button" onClick={onClearSharedDiary} className="shrink-0 hover:underline">
                  Remove
                </button>
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[var(--bg-canvas)]/45">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center space-y-4">
                  <div className="h-16 w-16 overflow-hidden rounded-full border border-[var(--border-hairline)]">
                    <MiloAvatar style={avatarStyle} className="h-16 w-16" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-medium text-[var(--text-primary)]">
                      Hey, {profile.displayName || 'friend'}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Type a note or send a voice note anytime.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTED_PROMPTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void sendMessage(p)}
                        className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-sage)]"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const audioSrc = localAudioUrls[msg.id] || msg.audioUrl;
                  return (
                    <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                          isUser
                            ? 'bg-[var(--accent-olive)] text-white dark:text-[#090909] rounded-br-md'
                            : 'border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] text-[var(--text-primary)] rounded-bl-md'
                        }`}
                      >
                        {audioSrc ? (
                          <div className="space-y-1.5 min-w-[210px]">
                            <p className="text-[11px] opacity-80">Voice note</p>
                            <audio src={audioSrc} controls className="h-8 w-full" />
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                        )}
                      </div>

                      {/* Suggested tasks to add */}
                      {msg.suggestedTasks && msg.suggestedTasks.length > 0 && (
                        <div className="mt-2 w-full max-w-[90%] space-y-1.5">
                          {msg.suggestedTasks.map((st, idx) => {
                            const cleanTime = normalizeDueTime(st.dueTime);
                            const dateLabel = st.dueDate
                              ? st.dueDate === todayISO()
                                ? 'Today'
                                : formatShortDate(st.dueDate)
                              : '';
                            const timeLabel = cleanTime ? format12HourLabel(cleanTime, '') : '';
                            const metaLabel = [dateLabel, timeLabel].filter(Boolean).join(' · ');
                            return (
                              <div
                                key={`${msg.id}-t-${idx}`}
                                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3 py-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`h-2 w-2 rounded-full shrink-0 ${PRIORITY_DOT[st.priority]}`} />
                                  <div className="min-w-0">
                                    <p className="truncate text-[var(--text-primary)] font-medium">{st.title}</p>
                                    {metaLabel && (
                                      <p className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                                        {metaLabel}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {st.status === 'added' ? (
                                  <span className="font-mono text-[11px] text-[var(--accent-sage)] shrink-0">Added</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onConfirmAddTask({
                                        title: st.title,
                                        notes: '',
                                        priority: st.priority,
                                        category: st.category || 'Personal',
                                        dueDate: st.dueDate || todayISO(),
                                        dueTime: cleanTime,
                                        recurring: 'none',
                                      });
                                      onUpdateSuggestedStatus(msg.id, idx, 'added');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-olive-soft)] px-2.5 py-1 font-medium text-[var(--accent-sage)] shrink-0"
                                  >
                                    <Plus className="h-3 w-3" />
                                    Add
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Suggested task completions ("Mark done ✓") */}
                      {msg.suggestedCompletions && msg.suggestedCompletions.length > 0 && (
                        <div className="mt-2 w-full max-w-[90%] space-y-1.5">
                          {msg.suggestedCompletions.map((sc, idx) => (
                            <div
                              key={`${msg.id}-c-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-sage)]/40 bg-[var(--accent-olive-soft)] px-3 py-2 text-xs"
                            >
                              <span className="truncate text-[var(--text-primary)]">{sc.title}</span>
                              {sc.status === 'done' ? (
                                <span className="font-mono text-[11px] text-[var(--accent-sage)] shrink-0">Done ✓</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const target = tasks.find((t) => t.id === sc.taskId);
                                    if (target && !target.completed) {
                                      onMarkTaskDone(sc.taskId);
                                    }
                                    onUpdateCompletionStatus(msg.id, idx, 'done');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-olive)] px-2.5 py-1 font-medium text-white dark:text-[#090909] shrink-0"
                                >
                                  <Check className="h-3 w-3" />
                                  Mark done ✓
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {streamingText && (
                <div className="flex items-start">
                  <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                    {streamingText}
                  </div>
                </div>
              )}

              {loading && !streamingText && (
                <div className="flex items-center gap-1.5 px-2 text-xs text-[var(--text-muted)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-sage)] animate-pulse" />
                  <span>{voiceSending ? `Listening to your voice note...` : `${companionName} is thinking...`}</span>
                </div>
              )}

              {error && (
                <p role="alert" className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-3 py-2 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
                  {error}
                </p>
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Inline Voice Note recorder (true voice note, NOT STT) */}
            {showVoiceRecorder && (
              <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] p-3 shrink-0">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Send a voice note
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowVoiceRecorder(false)}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                </div>
                <VoiceRecorder
                  maxDurationSec={120}
                  busy={voiceSending}
                  actionLabel="Send voice note"
                  onConfirm={(audio) => void handleSendVoiceNote(audio)}
                />
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] p-3 shrink-0"
            >
              <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-2.5 py-1.5">
                <button
                  type="button"
                  onClick={() => setShowVoiceRecorder((o) => !o)}
                  aria-label="Send a voice note"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                    showVoiceRecorder
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Mic className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={`Message ${companionName}...`}
                  className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive)] text-white dark:text-[#090909] disabled:opacity-35"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                </button>
              </div>
            </form>

            {/* Minimal right-side Settings Drawer (Avatar, Name, Memory, History, Clear) */}
            <AnimatePresence>
              {drawerOpen && (
                <>
                  <motion.button
                    type="button"
                    aria-label="Close settings"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setDrawerOpen(false)}
                    className="absolute inset-0 z-10 bg-black/40"
                  />
                  <motion.aside
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${companionName} settings`}
                    initial={{ x: '100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '100%' }}
                    transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                    className="absolute right-0 top-0 bottom-0 z-20 w-[85%] max-w-[320px] border-l border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] flex flex-col shadow-2xl"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3.5">
                      <h3 className="font-serif text-lg font-medium text-[var(--text-primary)]">
                        {companionName} settings
                      </h3>
                      <button
                        type="button"
                        onClick={() => setDrawerOpen(false)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
                      {/* Avatar Picker */}
                      <div className="flex flex-col items-center">
                        <div className="h-20 w-20 overflow-hidden rounded-full border border-[var(--border-hairline)]">
                          <MiloAvatar style={avatarStyle} className="h-20 w-20" />
                        </div>
                        <div className="mt-3 inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1">
                          {(['boy', 'girl'] as MiloAvatarStyle[]).map((style) => (
                            <button
                              key={style}
                              type="button"
                              onClick={() => handleAvatarChange(style)}
                              className={`rounded-full px-4 py-1 text-xs font-medium capitalize transition-colors ${
                                avatarStyle === style
                                  ? 'bg-[var(--accent-olive)] text-white dark:text-[#090909]'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {style}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Name */}
                      <form onSubmit={handleSaveName} className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
                        <label htmlFor="milo-name-input" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Name
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="milo-name-input"
                            type="text"
                            value={personaName}
                            onChange={(e) => setPersonaName(e.target.value)}
                            className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-sage)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded-xl bg-[var(--accent-olive)] px-3.5 py-2 text-xs font-medium text-white dark:text-[#090909]"
                          >
                            {personaSaved ? 'Saved' : 'Save'}
                          </button>
                        </div>
                      </form>

                      {/* Privacy & Memory */}
                      <div className="space-y-3.5 border-t border-[var(--border-hairline)] pt-4">
                        <label className="flex items-start justify-between gap-3 cursor-pointer">
                          <span className="text-xs text-[var(--text-secondary)]">
                            <span className="block font-medium text-[var(--text-primary)]">Remember chats</span>
                            Use recent messages for smoother replies.
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={rememberChats}
                            onClick={() => onUpdateProfile({ rememberChats: !rememberChats })}
                            className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                              rememberChats ? 'bg-[var(--accent-olive)]' : 'bg-[var(--border-strong)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-[#090909] transition-transform ${
                                rememberChats ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </label>

                        <label className="flex items-start justify-between gap-3 cursor-pointer">
                          <span className="text-xs text-[var(--text-secondary)]">
                            <span className="block font-medium text-[var(--text-primary)]">Store chat history</span>
                            Save chats across your devices.
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={storeChatHistory}
                            onClick={() => onUpdateProfile({ storeChatHistory: !storeChatHistory })}
                            className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                              storeChatHistory ? 'bg-[var(--accent-olive)]' : 'bg-[var(--border-strong)]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-[#090909] transition-transform ${
                                storeChatHistory ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </label>
                      </div>

                      {messages.length > 0 && (
                        <div className="border-t border-[var(--border-hairline)] pt-4">
                          <button
                            type="button"
                            onClick={() => {
                              setDrawerOpen(false);
                              onClearHistory();
                            }}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#c97a70]/50 px-4 py-2 text-xs font-medium text-[#8f2d23] dark:text-[#f4b9b0] hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Clear chat
                          </button>
                        </div>
                      )}

                      <div className="border-t border-[var(--border-hairline)] pt-4 flex items-start gap-2 text-xs text-[var(--text-muted)]">
                        <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-sage)]" />
                        <span>Private diary pages stay hidden unless you share one.</span>
                      </div>
                    </div>
                  </motion.aside>
                </>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}
