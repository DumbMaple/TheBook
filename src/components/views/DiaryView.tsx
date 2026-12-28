import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Edit3,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  Search,
  Trash2,
} from 'lucide-react';
import type { DiaryEntry, MemoryItem, MoodName } from '../../types';
import {
  formatShortDate,
  getMoodMeta,
  MOOD_LIST,
  todayISO,
} from '../../utils/planner';
import { OpenBookDoodle, StarDoodle } from '../Doodles';
import { MoodInPixels } from '../MoodInPixels';
import { ScrollReveal } from '../MotionPrimitives';
import { getAuthHeaders } from '../../lib/firebase';

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const DRAFT_KEY = 'the_book_diary_draft_v1';

interface DiaryDraft {
  title: string;
  body: string;
  mode: 'quick' | 'deep';
  mood: MoodName;
  tags: string;
}

function resizeImageToDataUrl(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => reject(new Error('Could not read image.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not open file.'));
    reader.readAsDataURL(file);
  });
}

export function DiaryView({
  entries,
  memories,
  companionName,
  openEntryId,
  onClearOpenEntry,
  onSaveEntry,
  onDeleteEntry,
  onShareEntryWithCompanion,
  onAddMemory,
  onDeleteMemory,
}: {
  uid?: string;
  entries: DiaryEntry[];
  memories: MemoryItem[];
  companionName: string;
  openEntryId?: string | null;
  onClearOpenEntry?: () => void;
  onSaveEntry: (payload: Omit<DiaryEntry, 'id' | 'createdAt' | 'updatedAt'>, editId?: string) => void;
  onDeleteEntry: (entry: DiaryEntry) => void;
  onShareEntryWithCompanion: (entry: DiaryEntry) => void;
  onAddMemory: (imageDataUrl: string, caption: string) => void;
  onDeleteMemory: (memory: MemoryItem) => void;
}) {
  const [subTab, setSubTab] = useState<'journal' | 'moods' | 'memories'>('journal');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mode, setMode] = useState<'quick' | 'deep'>('deep');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mood, setMood] = useState<MoodName>('Calm');
  const [tagsInput, setTagsInput] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [formError, setFormError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [memoryCaption, setMemoryCaption] = useState('');
  const [memoryError, setMemoryError] = useState('');

  // Optional native browser speech-to-text for Text Diary (always editable before saving)
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [speechNotice, setSpeechNotice] = useState('');
  const [transcribingFallback, setTranscribingFallback] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const fallbackRecorderRef = useRef<MediaRecorder | null>(null);
  const fallbackChunksRef = useRef<Blob[]>([]);

  // Open an exact entry when clicked from Calendar
  useEffect(() => {
    if (!openEntryId) return;
    const target = entries.find((item) => item.id === openEntryId);
    if (target) {
      setSubTab('journal');
      setEditingId(target.id);
      setMode(target.mode);
      setTitle(target.title);
      setBody(target.body);
      setMood(target.mood);
      setTagsInput(target.tags.join(', '));
      setDraftStatus('Editing');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      onClearOpenEntry?.();
    }
  }, [openEntryId, entries, onClearOpenEntry]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      try {
        if (fallbackRecorderRef.current && fallbackRecorderRef.current.state !== 'inactive') {
          fallbackRecorderRef.current.stop();
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const stopDictation = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    recognitionRef.current = null;
    try {
      if (fallbackRecorderRef.current && fallbackRecorderRef.current.state !== 'inactive') {
        fallbackRecorderRef.current.stop();
      }
    } catch {
      // Ignore stop errors
    }
    setListening(false);
    setInterimText('');
  };

  const startFallbackTranscription = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setSpeechNotice('Speech-to-text isn’t supported in this browser. Type normally or use your keyboard’s mic.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';
      const rec = new MediaRecorder(stream, { mimeType });
      fallbackChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) fallbackChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        fallbackRecorderRef.current = null;
        setListening(false);
        const blob = new Blob(fallbackChunksRef.current, { type: mimeType });
        if (blob.size < 400) return;
        setTranscribingFallback(true);
        setSpeechNotice('Transcribing...');
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const r = String(reader.result || '');
              const comma = r.indexOf(',');
              resolve(comma >= 0 ? r.slice(comma + 1) : r);
            };
            reader.onerror = () => reject(new Error('Read failed'));
            reader.readAsDataURL(blob);
          });
          const headers = await getAuthHeaders();
          const resp = await fetch('/api/diary/transcribe', {
            method: 'POST',
            headers,
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const ct = resp.headers.get('content-type') || '';
          if (!ct.includes('application/json')) {
            throw new Error('Transcription service unavailable right now.');
          }
          const data = (await resp.json()) as { transcript?: string; error?: string };
          if (!resp.ok || !data.transcript) {
            throw new Error(data.error || 'Could not transcribe right now.');
          }
          setBody((prev) => {
            const sep = prev && !/\s$/.test(prev) ? ' ' : '';
            return `${prev}${sep}${data.transcript!.trim()}`;
          });
          setSpeechNotice('');
        } catch (err) {
          setSpeechNotice(err instanceof Error ? err.message : 'Could not transcribe right now.');
        } finally {
          setTranscribingFallback(false);
        }
      };
      fallbackRecorderRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setSpeechNotice('Microphone permission was denied. Allow mic access in your browser settings or type normally.');
    }
  };

  const toggleDictation = () => {
    if (listening) {
      stopDictation();
      return;
    }
    setSpeechNotice('');
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startFallbackTranscription();
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = String(res?.[0]?.transcript || '');
          if (res?.isFinal) finalChunk += text;
          else interimChunk += text;
        }
        if (finalChunk.trim()) {
          setBody((prev) => {
            const sep = prev && !/\s$/.test(prev) ? ' ' : '';
            return `${prev}${sep}${finalChunk.trim()}`;
          });
          if (formError) setFormError('');
        }
        setInterimText(interimChunk.trim());
      };

      rec.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setSpeechNotice('Microphone permission was denied. Allow mic access in your browser settings or type normally.');
        } else if (code === 'no-speech') {
          setSpeechNotice('No speech detected. Try again or type normally.');
        } else if (code === 'network') {
          setSpeechNotice('Speech recognition needs a stable connection. You can keep typing normally.');
        } else if (code && code !== 'aborted') {
          setSpeechNotice('Could not start voice typing right now. You can type normally.');
        }
        stopDictation();
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        setInterimText('');
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setSpeechNotice('Could not start voice typing in this browser. You can type normally.');
      stopDictation();
    }
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<DiaryDraft>;
        if (d.body || d.title) {
          setTitle(d.title || '');
          setBody(d.body || '');
          setMode(d.mode === 'quick' ? 'quick' : 'deep');
          setMood(d.mood || 'Calm');
          setTagsInput(d.tags || '');
          setDraftStatus('Draft restored');
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (editingId) return;
    if (!title.trim() && !body.trim()) return;
    const timer = window.setTimeout(() => {
      try {
        const draft: DiaryDraft = { title, body, mode, mood, tags: tagsInput };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        setDraftStatus('Auto-saved');
      } catch {
        // ignore
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [title, body, mode, mood, tagsInput, editingId]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (!q) return true;
      return `${e.title} ${e.body} ${e.mood} ${e.tags.join(' ')} ${e.entryDate}`
        .toLowerCase()
        .includes(q);
    });
  }, [entries, searchQuery]);

  const handleQuickLogMood = (dateIso: string, nextMood: MoodName) => {
    const existing = entries.find((e) => e.entryDate === dateIso);
    if (existing) {
      onSaveEntry(
        {
          title: existing.title,
          body: existing.body,
          mode: existing.mode,
          mood: nextMood,
          tags: existing.tags,
          entryDate: existing.entryDate,
          entryTime: existing.entryTime,
        },
        existing.id,
      );
      return;
    }
    const now = new Date();
    onSaveEntry({
      title: 'Mood check-in',
      body: `Logged mood as ${nextMood}.`,
      mode: 'quick',
      mood: nextMood,
      tags: ['mood'],
      entryDate: dateIso,
      entryTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) {
      setFormError('Write even one short line before saving.');
      return;
    }
    const now = new Date();
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    const existing = editingId ? entries.find((item) => item.id === editingId) : undefined;
    onSaveEntry(
      {
        title: title.trim() || (mode === 'quick' ? 'Quick check-in' : 'Untitled page'),
        body: body.trim(),
        mode,
        mood,
        tags,
        entryDate: existing?.entryDate || todayISO(now),
        entryTime:
          existing?.entryTime ||
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      },
      editingId || undefined,
    );

    setTitle('');
    setBody('');
    setTagsInput('');
    setEditingId(null);
    setFormError('');
    setDraftStatus('Saved ✓');
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
    window.setTimeout(() => setDraftStatus(''), 2500);
  };

  const handleStartEdit = (entry: DiaryEntry) => {
    setSubTab('journal');
    setEditingId(entry.id);
    setMode(entry.mode);
    setTitle(entry.title);
    setBody(entry.body);
    setMood(entry.mood);
    setTagsInput(entry.tags.join(', '));
    setDraftStatus('Editing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMemoryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMemoryError('');
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      onAddMemory(dataUrl, memoryCaption || 'Saved moment');
      setMemoryCaption('');
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : 'Unable to add that photo.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-8 pb-16">
      <ScrollReveal>
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent-sage)] flex items-center gap-2">
            Private sanctuary
            <StarDoodle className="h-3.5 w-3.5" />
          </p>
          <h1 className="mt-1 text-4xl font-medium tracking-tight text-[var(--text-primary)]">
            My diary
          </h1>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
            <Lock className="h-3.5 w-3.5 text-[var(--accent-sage)]" />
            Private by default — never shared with {companionName} unless you click Share.
          </p>
        </div>
      </ScrollReveal>

      <div
        data-tour="diary-tabs"
        role="tablist"
        aria-label="Diary views"
        className="flex items-center gap-1 border-b border-[var(--border-hairline)] pb-1"
      >
        {[
          { id: 'journal', label: 'Journal' },
          { id: 'moods', label: 'Mood calendar' },
          { id: 'memories', label: 'Memories' },
        ].map((tab) => {
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSubTab(tab.id as 'journal' | 'moods' | 'memories')}
              className={`relative px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
              {isActive && (
                <motion.span
                  layoutId="diary-active-tab-line"
                  className="absolute inset-x-2 -bottom-1 h-0.5 rounded-full bg-[var(--accent-sage)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {subTab === 'journal' && (
        <div className="space-y-5">
          {/* TEXT | VOICE mode toggle inside Journal tab */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <ScrollReveal className="lg:col-span-7">
            <form onSubmit={handleSave} className="paper-card rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1">
                  <button
                    type="button"
                    onClick={() => setMode('quick')}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === 'quick'
                        ? 'bg-[var(--bg-paper-solid)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Quick check-in
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('deep')}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === 'deep'
                        ? 'bg-[var(--bg-paper-solid)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Deep diary
                  </button>
                </div>
                <span className="font-mono text-[11px] text-[var(--accent-sage)]">{draftStatus}</span>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">Mood</p>
                <div data-tour="diary-mood" className="mt-2 flex flex-wrap gap-2">
                  {MOOD_LIST.map((m) => {
                    const active = mood === m.name || getMoodMeta(mood).name === m.name;
                    return (
                      <button
                        key={m.name}
                        type="button"
                        onClick={() => setMood(m.name)}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[var(--text-primary)] bg-[var(--accent-olive-soft)] font-medium text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-[3px] border border-black/20"
                          style={{ backgroundColor: m.color }}
                          aria-hidden="true"
                        />
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Page title"
                aria-label="Diary entry title"
                className="w-full border-b border-[var(--border-hairline)] bg-transparent pb-2 font-serif text-2xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--accent-olive)] focus:outline-none"
              />

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    Your page
                  </span>
                  <button
                    type="button"
                    data-tour="diary-dictate"
                    onClick={toggleDictation}
                    disabled={transcribingFallback}
                    aria-pressed={listening}
                    aria-label={listening ? 'Stop voice typing' : 'Speak into text diary'}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-medium transition-colors ${
                      listening
                        ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {listening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>Listening… Stop</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        <span>{speechSupported ? 'Dictate' : 'Voice typing'}</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                    if (formError) setFormError('');
                  }}
                  rows={mode === 'quick' ? 4 : 9}
                  placeholder={
                    mode === 'quick'
                      ? 'Sum up today in one line...'
                      : 'Write freely — or tap Dictate to turn your voice into editable text.'
                  }
                  aria-label="Diary entry text"
                  className="w-full resize-y rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3.5 text-[16px] sm:text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
                />
                {listening && interimText && (
                  <p className="rounded-lg bg-[var(--accent-olive-soft)] px-3 py-1.5 text-xs italic text-[var(--accent-sage)]">
                    {interimText}
                  </p>
                )}
                {speechNotice && (
                  <p className="text-xs text-[var(--text-muted)]">{speechNotice}</p>
                )}
                {formError && <p className="mt-1.5 text-xs text-red-400">{formError}</p>}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Tags (comma-separated)"
                  aria-label="Diary tags"
                  className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
                />
                <div className="flex items-center gap-2 shrink-0">
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setTitle('');
                        setBody('');
                        setTagsInput('');
                        setDraftStatus('');
                      }}
                      className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 whitespace-nowrap"
                  >
                    {editingId ? 'Update' : 'Save page'}
                  </button>
                </div>
              </div>
            </form>
          </ScrollReveal>

          <ScrollReveal delay={0.08} className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl font-medium text-[var(--text-primary)]">Past pages</h2>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {entries.length}
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search entries..."
                aria-label="Search diary entries"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
            </div>

            {filteredEntries.length === 0 ? (
              <div className="paper-card rounded-2xl p-8 text-center space-y-3">
                <OpenBookDoodle className="mx-auto h-12 w-16 text-[var(--accent-sage)]" />
                <p className="text-sm text-[var(--text-secondary)]">
                  No pages match yet.
                </p>
              </div>
            ) : (
              <div className="space-y-4 max-h-[680px] overflow-y-auto pr-1">
                {filteredEntries.map((entry) => {
                  const moodMeta = getMoodMeta(entry.mood);
                  return (
                    <article key={entry.id} className="paper-card rounded-2xl p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-serif text-lg font-medium text-[var(--text-primary)] truncate">
                            {entry.title || 'Untitled page'}
                          </h3>
                          <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                            <span>{formatShortDate(entry.entryDate)} · {entry.entryTime}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-[3px] border border-black/20"
                              style={{ backgroundColor: moodMeta.color }}
                              aria-hidden="true"
                            />
                            <span>{moodMeta.label}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(entry)}
                            aria-label={`Edit diary entry "${entry.title}"`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry)}
                            aria-label={`Delete diary entry "${entry.title}"`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
                        {entry.body}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {entry.tags.length > 0 ? entry.tags.map((t) => `#${t}`).join(' ') : 'Private'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onShareEntryWithCompanion(entry)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-sage)] hover:underline whitespace-nowrap"
                        >
                          <MessageCircle className="h-3 w-3" />
                          Share with {companionName}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </ScrollReveal>
        </div>
        </div>
      )}

      {subTab === 'moods' && (
        <ScrollReveal>
          <MoodInPixels entries={entries} onQuickLogMood={handleQuickLogMood} />
        </ScrollReveal>
      )}

      {subTab === 'memories' && (
        <ScrollReveal className="space-y-6">
          <div className="paper-card rounded-2xl p-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="flex-1 space-y-2">
              <h2 className="text-2xl font-medium text-[var(--text-primary)]">Personal memories</h2>
              <p className="text-sm text-[var(--text-muted)]">
                Optional private snapshots stored only on this device.
              </p>
              <input
                type="text"
                value={memoryCaption}
                onChange={(e) => setMemoryCaption(e.target.value)}
                placeholder="Caption..."
                aria-label="Photo memory caption"
                className="w-full max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
              {memoryError && <p className="text-xs text-red-400">{memoryError}</p>}
            </div>

            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] whitespace-nowrap shrink-0">
              <Camera className="h-4 w-4" />
              Add photo
              <input
                type="file"
                accept="image/*"
                onChange={handleMemoryUpload}
                className="sr-only"
              />
            </label>
          </div>

          {memories.length === 0 ? (
            <div className="paper-card rounded-2xl p-12 text-center space-y-3">
              <OpenBookDoodle className="mx-auto h-12 w-16 text-[var(--accent-sage)]" />
              <p className="text-sm text-[var(--text-secondary)]">
                No memories added yet.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {memories.map((mem) => (
                <figure key={mem.id} className="paper-card rounded-2xl p-3">
                  <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-[var(--bg-paper-soft)]">
                    <img src={mem.imageDataUrl} alt={mem.caption} className="h-full w-full object-cover" />
                  </div>
                  <figcaption className="mt-3 flex items-center justify-between gap-2 px-1">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">{mem.caption}</p>
                      <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">{mem.date}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(mem)}
                      aria-label={`Delete memory "${mem.caption}"`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </ScrollReveal>
      )}
    </div>
  );
}
