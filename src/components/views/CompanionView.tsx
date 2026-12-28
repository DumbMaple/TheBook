import React, { useEffect, useRef, useState } from 'react';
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
  CompanionVibe,
  DiaryEntry,
  MiloAvatarStyle,
  SuggestedTask,
  TaskItem,
  UserProfile,
} from '../../types';
import type { TaskFormPayload } from '../TaskModal';
import { todayISO } from '../../utils/planner';
import { MiloAvatar, readMiloAvatar, saveMiloAvatar } from '../MiloAvatar';
import { VoiceRecorder, type RecordedAudio } from '../VoiceRecorder';
import { getAuthHeaders } from '../../lib/firebase';

const PRIORITY_DOT: Record<SuggestedTask['priority'], string> = {
  high: 'bg-[#c45c52] dark:bg-[#d9786f]',
  medium: 'bg-[var(--accent-sage)]',
  low: 'bg-[#4f8a6b] dark:bg-[#6cb08c]',
};

const PRIORITY_LABEL: Record<SuggestedTask['priority'], string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const SUGGESTED_PROMPTS = [
  'What should I focus on today?',
  'Help me plan my day.',
];

export function CompanionView({
  profile,
  tasks,
  messages,
  sharedDiaryEntry,
  connectedContext = '',
  onClearSharedDiary,
  onUpdateProfile,
  onAppendMessage,
  onUpdateSuggestedStatus,
  onClearHistory,
  onConfirmAddTask,
}: {
  profile: UserProfile;
  tasks: TaskItem[];
  messages: CompanionMessage[];
  sharedDiaryEntry: DiaryEntry | null;
  connectedContext?: string;
  onClearSharedDiary: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onAppendMessage: (msg: CompanionMessage) => void;
  onUpdateSuggestedStatus: (messageId: string, idx: number, status: 'added' | 'dismissed') => void;
  onClearHistory: () => void;
  onConfirmAddTask: (payload: TaskFormPayload) => void;
}) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [personaName, setPersonaName] = useState(profile.companionName);
  const [personaVibe, setPersonaVibe] = useState<CompanionVibe>(profile.companionVibe || 'gentle');
  const [avatarStyle, setAvatarStyle] = useState<MiloAvatarStyle>(
    profile.miloAvatar || readMiloAvatar(),
  );
  const [personaSaved, setPersonaSaved] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const rememberChats = profile.rememberChats !== false;
  const storeChatHistory = profile.storeChatHistory !== false;

  useEffect(() => {
    setPersonaName(profile.companionName);
    setPersonaVibe(profile.companionVibe || 'gentle');
    if (profile.miloAvatar) {
      setAvatarStyle(profile.miloAvatar);
      saveMiloAvatar(profile.miloAvatar);
    }
  }, [profile.companionName, profile.companionVibe, profile.miloAvatar]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, loading]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const handleAvatarChange = (next: MiloAvatarStyle) => {
    setAvatarStyle(next);
    saveMiloAvatar(next);
    onUpdateProfile({ miloAvatar: next });
  };

  const handleSavePersona = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = personaName.trim() || 'Milo';
    onUpdateProfile({ companionName: clean.slice(0, 40), companionVibe: personaVibe });
    setPersonaSaved(true);
    window.setTimeout(() => setPersonaSaved(false), 2200);
  };

  const handleTranscribeVoiceNote = async (audio: RecordedAudio) => {
    setError('');
    setTranscribing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const comma = result.indexOf(',');
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read audio clip.'));
        reader.readAsDataURL(audio.blob);
      });

      const headers = await getAuthHeaders();
      const res = await fetch('/api/companion/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: audio.mimeType,
        }),
      });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok || !data.transcript) {
        throw new Error(data.error || 'Could not transcribe voice note right now.');
      }
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${data.transcript}` : data.transcript || ''));
      setShowVoiceRecorder(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice transcription failed.');
    } finally {
      setTranscribing(false);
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
      sharedDiaryTitle: sharedDiaryEntry?.title || undefined,
    };
    onAppendMessage(userMsg);
    setLoading(true);

    const attachedDiary = sharedDiaryEntry
      ? {
          title: sharedDiaryEntry.title,
          mood: sharedDiaryEntry.mood,
          entryDate: sharedDiaryEntry.entryDate,
          body: sharedDiaryEntry.body,
        }
      : null;

    const payload = {
      message: text,
      companionName: profile.companionName,
      companionVibe: profile.companionVibe,
      userName: profile.displayName,
      today: todayISO(),
      dailyIntention: profile.dailyIntention,
      rememberChats,
      connectedContext,
      history: rememberChats
        ? messages.slice(-8).map((m) => ({ role: m.role, text: m.text }))
        : [],
      tasks: tasks.slice(0, 30).map((t) => ({
        title: t.title,
        completed: t.completed,
        priority: t.priority,
        dueDate: t.dueDate,
        dueTime: t.dueTime,
        category: t.category,
      })),
      sharedDiaryEntry: attachedDiary,
    };

    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);

    const normalizeSuggested = (arr: unknown): SuggestedTask[] =>
      Array.isArray(arr)
        ? arr.map((item) => {
            const st = (item || {}) as Partial<SuggestedTask>;
            return {
              title: String(st.title || '').slice(0, 160),
              dueDate: st.dueDate || '',
              dueTime: st.dueTime || '',
              priority: st.priority === 'high' || st.priority === 'low' ? st.priority : 'medium',
              category: String(st.category || 'Personal').slice(0, 40),
              notes: '',
              status: 'pending' as const,
            };
          })
        : [];

    try {
      const headers = await getAuthHeaders();
      let finalReply = '';
      let finalTasks: SuggestedTask[] = [];
      let streamedOk = false;

      // Primary: fast SSE streaming endpoint
      try {
        const res = await fetch('/api/companion/chat/stream', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (res.ok && res.body && (res.headers.get('content-type') || '').includes('text/event-stream')) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let sseBuf = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            sseBuf += decoder.decode(value, { stream: true });
            const blocks = sseBuf.split('\n\n');
            sseBuf = blocks.pop() || '';
            for (const block of blocks) {
              const line = block.split('\n').find((l) => l.startsWith('data:'));
              if (!line) continue;
              const rawJson = line.slice(5).trim();
              if (!rawJson) continue;
              const ev = JSON.parse(rawJson) as {
                type?: string;
                text?: string;
                suggestedTasks?: unknown[];
                error?: string;
              };
              if (ev.type === 'delta' && ev.text) {
                finalReply += ev.text;
                setStreamingText(finalReply);
              } else if (ev.type === 'tasks') {
                finalTasks = normalizeSuggested(ev.suggestedTasks);
              } else if (ev.type === 'error') {
                throw new Error(ev.error || `Could not reach ${profile.companionName}.`);
              } else if (ev.type === 'done') {
                streamedOk = true;
              }
            }
          }
          if (finalReply.trim()) streamedOk = true;
        }
      } catch (streamErr) {
        if (controller.signal.aborted) throw streamErr;
        // Fall through cleanly to backward-compatible JSON route
      }

      if (!streamedOk) {
        const res = await fetch('/api/companion/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Could not reach ${profile.companionName}.`);
        }
        finalReply = data.reply || "I'm right here with you. One clear step at a time.";
        finalTasks = normalizeSuggested(data.suggestedTasks);
      }

      const assistantMsg: CompanionMessage = {
        id: `msg-a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: finalReply.trim() || "I'm right here with you. One clear step at a time.",
        createdAt: new Date().toISOString(),
        suggestedTasks: finalTasks,
      };
      setStreamingText('');
      onAppendMessage(assistantMsg);
      if (sharedDiaryEntry) onClearSharedDiary();
    } catch (err) {
      setStreamingText('');
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError(`${profile.companionName} took too long to reply. Please try again.`);
      } else {
        setError(err instanceof Error ? err.message : `Something went wrong reaching ${profile.companionName}.`);
      }
    } finally {
      window.clearTimeout(timeoutId);
      abortRef.current = null;
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleConfirmSuggested = (msgId: string, idx: number, st: SuggestedTask) => {
    onConfirmAddTask({
      title: st.title,
      notes: '',
      priority: st.priority,
      category: st.category || 'Personal',
      dueDate: st.dueDate || todayISO(),
      dueTime: st.dueTime || '',
      recurring: 'none',
    });
    onUpdateSuggestedStatus(msgId, idx, 'added');
  };

  const lastUserMessageId = [...messages].reverse().find((m) => m.role === 'user')?.id;

  return (
    <div className="relative max-w-4xl mx-auto pb-8">
      {/* Main full-focus iMessage-style Chat Window */}
      <div className="paper-card flex flex-col rounded-3xl overflow-hidden min-h-[calc(100vh-11rem)] max-h-[calc(100vh-8rem)]">
        {/* Clean header bar with avatar, status, and right-side 3-bar settings button */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/95 px-4 sm:px-5 py-3">
          <div className="w-9 shrink-0" aria-hidden="true" />

          <div className="flex flex-col items-center text-center min-w-0">
            <div className="h-11 w-11 overflow-hidden rounded-full border border-[var(--border-hairline)] shadow-xs">
              <MiloAvatar style={avatarStyle} className="h-11 w-11" />
            </div>
            <h1 className="mt-1 font-sans text-sm font-semibold text-[var(--text-primary)] leading-tight truncate max-w-[200px]">
              {profile.companionName || 'Milo'}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
              <span className={`h-1.5 w-1.5 rounded-full ${loading ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'}`} />
              {loading ? 'Typing...' : !storeChatHistory ? 'Session only' : !rememberChats ? 'Fresh replies' : 'Active'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Open ${profile.companionName || 'Milo'} settings`}
            aria-expanded={drawerOpen}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-paper)]"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>

        {/* Messages scroll area */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 space-y-2.5 bg-[var(--bg-paper-solid)]/55">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center space-y-5">
              <div className="h-20 w-20 overflow-hidden rounded-full border border-[var(--border-hairline)] shadow-sm">
                <MiloAvatar style={avatarStyle} className="h-20 w-20" />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-medium text-[var(--text-primary)]">
                  Hey, {profile.displayName || 'friend'}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Send a message to start chatting.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-sage)] hover:text-[var(--text-primary)]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isLastUser = isUser && msg.id === lastUserMessageId;
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.18 }}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className={`flex items-end gap-2 max-w-[85%] ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                    {!isUser && (
                      <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-[var(--border-hairline)] mb-0.5">
                        <MiloAvatar style={avatarStyle} className="h-7 w-7" />
                      </div>
                    )}
                    <div
                      className={`px-4 py-2.5 text-[14px] leading-[1.45] ${
                        isUser
                          ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white rounded-[20px] rounded-br-[6px]'
                          : 'bg-[#E9E9EB] dark:bg-[#262629] text-[#111827] dark:text-[#F5F5F7] rounded-[20px] rounded-bl-[6px]'
                      }`}
                    >
                      {msg.sharedDiaryTitle && (
                        <p className="mb-1 text-[11px] opacity-80 border-b border-current/20 pb-1">
                          Shared page: &ldquo;{msg.sharedDiaryTitle}&rdquo;
                        </p>
                      )}
                      <p className="whitespace-pre-line">{msg.text}</p>
                    </div>
                  </div>

                  {isLastUser && (
                    <span className="mt-1 pr-1 text-[12px] font-medium text-[var(--text-muted)]">
                      {storeChatHistory ? 'Delivered' : 'Sent (not saved)'}
                    </span>
                  )}

                  {/* Suggested tasks awaiting explicit user confirmation */}
                  {msg.suggestedTasks && msg.suggestedTasks.length > 0 && (
                    <div className="mt-2 ml-9 w-full max-w-[80%] space-y-2">
                      {msg.suggestedTasks.map((st, idx) => (
                        <div
                          key={`${msg.id}-st-${idx}`}
                          className={`flex flex-col gap-2.5 rounded-2xl border p-3 sm:flex-row sm:items-center sm:justify-between task-priority-${st.priority}`}
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${PRIORITY_DOT[st.priority]}`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[var(--text-primary)]">{st.title}</p>
                              <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                                {PRIORITY_LABEL[st.priority]} · {st.category}
                                {st.dueDate ? ` · ${st.dueDate}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {st.status === 'added' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-sage)]">
                                <Check className="h-3.5 w-3.5" /> Added
                              </span>
                            ) : st.status === 'dismissed' ? (
                              <span className="text-xs text-[var(--text-muted)]">Skipped</span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onUpdateSuggestedStatus(msg.id, idx, 'dismissed')}
                                  className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                >
                                  Skip
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmSuggested(msg.id, idx, st)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#007AFF] dark:bg-[#0A84FF] px-3 py-1 text-xs font-medium text-white"
                                >
                                  <Plus className="h-3 w-3" /> Add
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              );
            })
          )}

          {/* Live streaming reply or typing indicator bubble */}
          {loading && (
            <div className="flex items-end gap-2">
              <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-[var(--border-hairline)]">
                <MiloAvatar style={avatarStyle} className="h-7 w-7" />
              </div>
              {streamingText ? (
                <div className="max-w-[85%] rounded-[20px] rounded-bl-[6px] bg-[#E9E9EB] dark:bg-[#262629] px-4 py-2.5 text-[14px] leading-[1.45] text-[#111827] dark:text-[#F5F5F7]">
                  <p className="whitespace-pre-line">{streamingText}</p>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1 rounded-[20px] rounded-bl-[6px] bg-[#E9E9EB] dark:bg-[#262629] px-4 py-3">
                  <span className="h-2 w-2 rounded-full bg-[#8E8E93] animate-bounce" />
                  <span className="h-2 w-2 rounded-full bg-[#8E8E93] animate-bounce [animation-delay:120ms]" />
                  <span className="h-2 w-2 rounded-full bg-[#8E8E93] animate-bounce [animation-delay:240ms]" />
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-2.5 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]"
            >
              {error}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Attached shared diary entry preview */}
        {sharedDiaryEntry && (
          <div className="mx-4 mb-2 flex items-center justify-between rounded-xl border border-[var(--accent-sage)]/40 bg-[var(--accent-olive-soft)] px-3.5 py-2 text-xs text-[var(--accent-sage)]">
            <span className="truncate">
              Sharing page: <strong>{sharedDiaryEntry.title || 'Untitled'}</strong>
            </span>
            <button
              type="button"
              onClick={onClearSharedDiary}
              aria-label="Remove shared diary entry"
              className="ml-2 p-1 hover:opacity-70"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Optional inline voice recorder panel for Milo voice notes */}
        {showVoiceRecorder && (
          <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/95 px-3 sm:px-4 pt-3">
            <VoiceRecorder
              compact
              maxDurationSec={120}
              busy={transcribing}
              actionLabel="Transcribe to chat"
              onConfirm={handleTranscribeVoiceNote}
              onCancel={() => setShowVoiceRecorder(false)}
            />
          </div>
        )}

        {/* iMessage pill composer with Voice Note mic */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/95 px-3 sm:px-4 py-3 flex items-center gap-2"
        >
          <button
            type="button"
            disabled={loading || transcribing}
            onClick={() => setShowVoiceRecorder((o) => !o)}
            aria-label={showVoiceRecorder ? 'Hide voice recorder' : 'Record a voice note'}
            className={`flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${
              showVoiceRecorder
                ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Mic className="h-4 w-4" />
          </button>

          <div className="flex flex-1 items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] pl-4 pr-1.5 py-1.5 min-w-0">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Message ${profile.companionName || 'Milo'}...`}
              aria-label="Message Milo"
              className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || transcribing || !input.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[#007AFF] dark:bg-[#0A84FF] text-white transition-opacity hover:opacity-90 disabled:opacity-35"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
        </form>
      </div>

      {/* Right-side Customization Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close settings panel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-black/35"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={`${profile.companionName || 'Milo'} settings`}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-sm border-l border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
                <h2 className="text-xl font-medium text-[var(--text-primary)]">
                  {profile.companionName || 'Milo'} settings
                </h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close drawer"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
                {/* Avatar Picker */}
                <div className="flex flex-col items-center text-center">
                  <div className="h-24 w-24 overflow-hidden rounded-full border-2 border-[var(--border-hairline)] shadow-sm">
                    <MiloAvatar style={avatarStyle} className="h-24 w-24" />
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Choose avatar"
                    className="mt-4 inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1"
                  >
                    {(['boy', 'girl'] as MiloAvatarStyle[]).map((style) => {
                      const active = avatarStyle === style;
                      return (
                        <button
                          key={style}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleAvatarChange(style)}
                          className={`rounded-full px-5 py-1.5 text-xs font-medium capitalize transition-all ${
                            active
                              ? 'bg-[var(--accent-olive)] text-white dark:text-[#090909] shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {style}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Name & Vibe */}
                <form onSubmit={handleSavePersona} className="space-y-4 border-t border-[var(--border-hairline)] pt-5">
                  <div>
                    <label htmlFor="companion-name-input" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Name
                    </label>
                    <input
                      id="companion-name-input"
                      type="text"
                      value={personaName}
                      onChange={(e) => setPersonaName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-sage)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="companion-vibe-select" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Vibe
                    </label>
                    <select
                      id="companion-vibe-select"
                      value={personaVibe}
                      onChange={(e) => setPersonaVibe(e.target.value as CompanionVibe)}
                      className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-sage)] focus:outline-none"
                    >
                      <option value="gentle">Soft Bestie</option>
                      <option value="coach">Lock-In Coach</option>
                      <option value="calm">Low-Key Zen</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--accent-sage)]">
                      {personaSaved ? 'Saved' : ''}
                    </span>
                    <button
                      type="submit"
                      className="rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90"
                    >
                      Save
                    </button>
                  </div>
                </form>

                {/* Memory & Chat History Toggles */}
                <div className="space-y-4 border-t border-[var(--border-hairline)] pt-5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
                    Memory &amp; privacy
                  </p>

                  <label className="flex items-start justify-between gap-4 cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-[var(--text-primary)]">
                        Remember previous chats
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                        Give personalized replies using recent chat context.
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rememberChats}
                      aria-label="Remember previous chats"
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

                  <label className="flex items-start justify-between gap-4 cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-[var(--text-primary)]">
                        Store previous chats
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                        Save chat history to your account across devices.
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={storeChatHistory}
                      aria-label="Store previous chats"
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

                {/* Clear chat */}
                {messages.length > 0 && (
                  <div className="border-t border-[var(--border-hairline)] pt-5">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onClearHistory();
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#c97a70]/50 px-4 py-2.5 text-xs font-medium text-[#8f2d23] dark:text-[#f4b9b0] hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear chat history
                    </button>
                  </div>
                )}

                <div className="border-t border-[var(--border-hairline)] pt-4 flex items-start gap-2 text-xs text-[var(--text-muted)] leading-relaxed">
                  <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-sage)]" />
                  <span>Private diary pages stay hidden unless you share one.</span>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
