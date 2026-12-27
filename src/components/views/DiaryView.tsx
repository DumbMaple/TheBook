import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Edit3,
  Lock,
  MessageCircle,
  Mic,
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
import {
  deleteVoiceDiaryEntry,
  listVoiceDiaryEntries,
  saveVoiceDiaryEntry,
  type VoiceDiaryEntry,
} from '../../utils/voiceDiaryDb';
import {
  deleteVoiceDiaryCloud,
  migrateLocalVoiceDiaryToCloud,
  subscribeVoiceDiaryCloud,
  uploadVoiceDiaryCloud,
  type CloudSyncState,
  type CloudVoiceDiaryRecord,
} from '../../utils/cloudSync';
import { OpenBookDoodle, StarDoodle } from '../Doodles';
import { MoodInPixels } from '../MoodInPixels';
import { ScrollReveal } from '../MotionPrimitives';
import { formatDuration, VoiceRecorder, type RecordedAudio } from '../VoiceRecorder';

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
  uid,
  entries,
  memories,
  companionName,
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

  // Voice Diary state (cloud-synced via Firebase Storage + Firestore with safe local migration)
  const [entryFormat, setEntryFormat] = useState<'text' | 'voice'>('text');
  const [voiceTitle, setVoiceTitle] = useState('');
  const [cloudVoiceEntries, setCloudVoiceEntries] = useState<CloudVoiceDiaryRecord[]>([]);
  const [localVoiceEntries, setLocalVoiceEntries] = useState<Array<VoiceDiaryEntry & { objectUrl: string }>>([]);
  const [voiceSyncState, setVoiceSyncState] = useState<CloudSyncState>('idle');
  const [voiceSyncMsg, setVoiceSyncMsg] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [voiceSaving, setVoiceSaving] = useState(false);

  const loadLocalVoiceEntries = async () => {
    try {
      const rows = await listVoiceDiaryEntries();
      setLocalVoiceEntries((prev) => {
        prev.forEach((p) => URL.revokeObjectURL(p.objectUrl));
        return rows.map((r) => ({ ...r, objectUrl: URL.createObjectURL(r.blob) }));
      });
    } catch {
      // Non-fatal fallback
    }
  };

  useEffect(() => {
    void loadLocalVoiceEntries();
    return () => {
      setLocalVoiceEntries((prev) => {
        prev.forEach((p) => URL.revokeObjectURL(p.objectUrl));
        return [];
      });
    };
  }, []);

  useEffect(() => {
    if (!uid) {
      setCloudVoiceEntries([]);
      setVoiceSyncState('idle');
      return;
    }
    void migrateLocalVoiceDiaryToCloud(uid);
    const unsub = subscribeVoiceDiaryCloud(
      uid,
      (rows) => setCloudVoiceEntries(rows),
      (state, msg) => {
        setVoiceSyncState(state);
        setVoiceSyncMsg(msg || '');
      },
    );
    return unsub;
  }, [uid]);

  // Merge cloud entries + any un-migrated local entries without duplicates
  const displayedVoiceEntries = useMemo(() => {
    const cloudIds = new Set(cloudVoiceEntries.map((c) => c.id));
    const merged: Array<{
      id: string;
      title: string;
      mood: MoodName;
      durationSec: number;
      entryDate: string;
      createdAt: string;
      audioSrc: string;
      storagePath: string;
      isCloud: boolean;
    }> = cloudVoiceEntries.map((c) => ({
      id: c.id,
      title: c.title,
      mood: c.mood,
      durationSec: c.durationSec,
      entryDate: c.entryDate,
      createdAt: c.createdAt,
      audioSrc: c.downloadUrl,
      storagePath: c.storagePath,
      isCloud: true,
    }));

    for (const l of localVoiceEntries) {
      if (cloudIds.has(l.id)) continue;
      merged.push({
        id: l.id,
        title: l.title,
        mood: l.mood,
        durationSec: l.durationSec,
        entryDate: l.entryDate,
        createdAt: l.createdAt,
        audioSrc: l.objectUrl,
        storagePath: '',
        isCloud: false,
      });
    }
    merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return merged;
  }, [cloudVoiceEntries, localVoiceEntries]);

  const handleSaveVoice = async (audio: RecordedAudio) => {
    setVoiceError('');
    setVoiceSaving(true);
    const entry: VoiceDiaryEntry = {
      id: `vd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      title: voiceTitle.trim().slice(0, 120) || 'Voice reflection',
      mood,
      durationSec: audio.durationSec,
      mimeType: audio.mimeType,
      entryDate: todayISO(),
      createdAt: new Date().toISOString(),
      blob: audio.blob,
    };

    try {
      // Keep local backup intact so recordings are never lost offline
      await saveVoiceDiaryEntry(entry);
      await loadLocalVoiceEntries();
      if (uid) {
        setVoiceSyncState('syncing');
        await uploadVoiceDiaryCloud(uid, entry);
        setVoiceSyncState('synced');
        setVoiceSyncMsg('');
      }
      setVoiceTitle('');
    } catch (err) {
      setVoiceSyncState('error');
      setVoiceError(
        err instanceof Error
          ? err.message
          : 'Saved on this device, but cloud sync could not complete.',
      );
    } finally {
      setVoiceSaving(false);
    }
  };

  const handleDeleteVoice = async (item: { id: string; storagePath: string; isCloud: boolean }) => {
    setVoiceError('');
    try {
      await deleteVoiceDiaryEntry(item.id).catch(() => {});
      setLocalVoiceEntries((prev) => {
        const target = prev.find((p) => p.id === item.id);
        if (target) URL.revokeObjectURL(target.objectUrl);
        return prev.filter((p) => p.id !== item.id);
      });
      if (uid && item.isCloud) {
        await deleteVoiceDiaryCloud(uid, { id: item.id, storagePath: item.storagePath });
      }
    } catch {
      setVoiceError('Could not remove voice entry.');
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
          <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-1 min-h-[42px]" role="tablist" aria-label="Journal entry format">
            <button
              type="button"
              role="tab"
              aria-selected={entryFormat === 'text'}
              onClick={() => setEntryFormat('text')}
              className={`min-h-[34px] rounded-lg px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                entryFormat === 'text'
                  ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              TEXT
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryFormat === 'voice'}
              onClick={() => setEntryFormat('voice')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                entryFormat === 'voice'
                  ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              VOICE
            </button>
          </div>

          {entryFormat === 'voice' ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-7 paper-card rounded-2xl p-5 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-2xl font-medium text-[var(--text-primary)]">
                    Voice Diary
                  </h2>
                  {uid && voiceSyncState !== 'idle' && (
                    <span className="font-mono text-[12px] text-[var(--accent-sage)]">
                      {voiceSaving
                        ? 'Uploading...'
                        : voiceSyncState === 'syncing'
                          ? 'Syncing...'
                          : voiceSyncState === 'synced'
                            ? 'Synced'
                            : voiceSyncState === 'offline'
                              ? 'Offline'
                              : voiceSyncMsg || 'Sync paused'}
                    </span>
                  )}
                </div>

                {voiceError && (
                  <p role="alert" className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-3.5 py-2 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
                    {voiceError}
                  </p>
                )}

                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">Mood</p>
                  <div className="mt-2 flex flex-wrap gap-2">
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
                  value={voiceTitle}
                  onChange={(e) => setVoiceTitle(e.target.value)}
                  placeholder="Optional title (e.g., Late-night thoughts)"
                  aria-label="Voice diary title"
                  className="w-full border-b border-[var(--border-hairline)] bg-transparent pb-2 font-serif text-2xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--accent-olive)] focus:outline-none"
                />

                <VoiceRecorder
                  maxDurationSec={300}
                  busy={voiceSaving}
                  actionLabel="Save voice entry"
                  onConfirm={handleSaveVoice}
                />
              </div>

              <div className="lg:col-span-5 paper-card rounded-2xl p-5 sm:p-6 space-y-4">
                <h3 className="font-serif text-xl font-medium text-[var(--text-primary)]">
                  Saved recordings ({displayedVoiceEntries.length})
                </h3>
                {displayedVoiceEntries.length === 0 ? (
                  <p className="py-6 text-sm text-[var(--text-muted)]">
                    No voice reflections yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {displayedVoiceEntries.map((ve) => {
                      const meta = getMoodMeta(ve.mood);
                      return (
                        <div
                          key={ve.id}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                                {ve.title}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 tabular-nums">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-[2px] border border-black/20"
                                  style={{ backgroundColor: meta.color }}
                                  aria-hidden="true"
                                />
                                <span>{meta.label}</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatShortDate(ve.entryDate)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatDuration(ve.durationSec)}</span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteVoice(ve)}
                              aria-label={`Delete voice entry "${ve.title}"`}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <audio src={ve.audioSrc} controls className="w-full h-9" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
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
                <div className="mt-2 flex flex-wrap gap-2">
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

              <div>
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
                      : 'Write freely — this space is yours.'
                  }
                  aria-label="Diary entry text"
                  className={`w-full resize-y rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none ${
                    mode === 'deep' ? 'lined-paper py-2' : ''
                  }`}
                />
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
          )}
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
