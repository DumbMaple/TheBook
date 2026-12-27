import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { DiaryEntry, MoodName } from '../types';
import {
  formatShortDate,
  getDaysInMonth,
  getMoodMeta,
  MOOD_LIST,
  todayISO,
} from '../utils/planner';

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function makeIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function MoodInPixels({
  entries,
  onQuickLogMood,
}: {
  entries: DiaryEntry[];
  onQuickLogMood: (dateIso: string, mood: MoodName) => void;
}) {
  const today = todayISO();
  const currentYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [selectedIso, setSelectedIso] = useState<string | null>(null);
  const [filterMood, setFilterMood] = useState<MoodName | null>(null);

  const entryByDate = useMemo(() => {
    const map = new Map<string, DiaryEntry>();
    entries.forEach((e) => {
      if (!map.has(e.entryDate)) {
        map.set(e.entryDate, e);
      }
    });
    return map;
  }, [entries]);

  const loggedCountForYear = useMemo(() => {
    let count = 0;
    const prefix = `${year}-`;
    entryByDate.forEach((_entry, iso) => {
      if (iso.startsWith(prefix)) count += 1;
    });
    return count;
  }, [entryByDate, year]);

  const selectedEntry = selectedIso ? entryByDate.get(selectedIso) : undefined;
  const selectedMood = selectedEntry ? getMoodMeta(selectedEntry.mood) : undefined;

  return (
    <div className="dot-grid-paper mx-auto max-w-[600px] rounded-2xl border border-[var(--border-hairline)] p-5 sm:p-6 shadow-[var(--paper-shadow)] space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--accent-sage)]">
            Year at a glance · {loggedCountForYear} logged
          </p>
          <h2 className="mt-1 font-serif text-2xl sm:text-3xl font-medium tracking-tight text-[var(--text-primary)]">
            Mood in pixels
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Tap any day square to paint its mood color, or tap a color below to highlight it.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            aria-label="Previous year"
            onClick={() => setYear((y) => y - 1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[60px] text-center font-mono text-sm font-medium tabular-nums text-[var(--text-primary)]">
            {year}
          </span>
          <button
            type="button"
            aria-label="Next year"
            onClick={() => setYear((y) => y + 1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-paper-soft)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inline quick mood picker when a day square is clicked (no emojis!) */}
      <AnimatePresence>
        {selectedIso && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.22 }}
            className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-paper-soft)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono text-xs font-medium text-[var(--text-primary)] tabular-nums">
                  {formatShortDate(selectedIso)}, {selectedIso.slice(0, 4)}
                </span>
                {selectedMood && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    <span
                      className="h-2.5 w-2.5 rounded-[3px] border border-black/15"
                      style={{ backgroundColor: selectedMood.color }}
                    />
                    {selectedMood.label}
                  </span>
                )}
              </div>
              <button
                type="button"
                aria-label="Close day mood picker"
                onClick={() => setSelectedIso(null)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedEntry && selectedEntry.title && (
              <p className="text-xs text-[var(--text-secondary)] truncate">
                Latest page: <span className="font-medium text-[var(--text-primary)]">{selectedEntry.title}</span>
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {MOOD_LIST.map((m) => {
                const isSelected = selectedMood?.name === m.name;
                return (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => {
                      onQuickLogMood(selectedIso, m.name);
                      setSelectedIso(null);
                    }}
                    className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-transform hover:-translate-y-0.5 ${
                      isSelected
                        ? 'border-[var(--text-primary)] bg-[var(--bg-paper-solid)] font-medium text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-[3px] border border-black/20 shrink-0"
                      style={{ backgroundColor: m.color }}
                      aria-hidden="true"
                    />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Yearly Mood in Pixels Grid: 1-31 rows x J F M A M J J A S O N D columns */}
      <div className="overflow-x-auto py-1">
        <div className="mx-auto w-fit rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/92 p-3 sm:p-4 shadow-xs">
          {/* Month initial headers */}
          <div className="grid grid-cols-[22px_repeat(12,20px)] sm:grid-cols-[24px_repeat(12,22px)] gap-[2px] mb-1.5 items-end">
            <span aria-hidden="true" />
            {MONTH_LETTERS.map((letter, mIdx) => (
              <span
                key={`${MONTH_NAMES[mIdx]}-${letter}`}
                title={MONTH_NAMES[mIdx]}
                className="text-center font-mono text-[11px] font-semibold text-[var(--text-primary)] leading-none"
              >
                {letter}
              </span>
            ))}
          </div>

          {/* Day rows 1..31 */}
          <div className="space-y-[2px]">
            {Array.from({ length: 31 }, (_, rowIdx) => {
              const day = rowIdx + 1;
              return (
                <div
                  key={day}
                  className="grid grid-cols-[22px_repeat(12,20px)] sm:grid-cols-[24px_repeat(12,22px)] gap-[2px] items-center"
                >
                  <span className="pr-1 text-right font-mono text-[10px] tabular-nums text-[var(--text-muted)] leading-none">
                    {day}
                  </span>

                  {MONTH_LETTERS.map((_letter, mIdx) => {
                    const maxDays = getDaysInMonth(year, mIdx);
                    if (day > maxDays) {
                      return (
                        <span
                          key={`empty-${year}-${mIdx + 1}-${day}`}
                          aria-hidden="true"
                          className="h-[15px] w-full sm:h-[16px]"
                        />
                      );
                    }

                    const iso = makeIso(year, mIdx, day);
                    const entry = entryByDate.get(iso);
                    const moodMeta = entry ? getMoodMeta(entry.mood) : null;
                    const isToday = iso === today;
                    const isSelected = iso === selectedIso;
                    const dimmedByFilter =
                      filterMood !== null && (!moodMeta || moodMeta.name !== filterMood);

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelectedIso(isSelected ? null : iso)}
                        title={
                          moodMeta
                            ? `${MONTH_NAMES[mIdx]} ${day}, ${year} — ${moodMeta.label}`
                            : `${MONTH_NAMES[mIdx]} ${day}, ${year} — tap to log mood`
                        }
                        aria-label={
                          moodMeta
                            ? `${MONTH_NAMES[mIdx]} ${day}, ${year}: ${moodMeta.label}`
                            : `${MONTH_NAMES[mIdx]} ${day}, ${year}: no mood logged`
                        }
                        className={`h-[15px] w-full sm:h-[16px] rounded-[2px] border transition-transform duration-150 hover:scale-125 hover:z-10 relative ${
                          isSelected
                            ? 'ring-2 ring-[var(--text-primary)] z-10 scale-110'
                            : isToday
                              ? 'ring-2 ring-[var(--accent-sage)] z-10'
                              : ''
                        } ${dimmedByFilter ? 'opacity-20' : 'opacity-100'}`}
                        style={{
                          backgroundColor: moodMeta ? moodMeta.color : 'transparent',
                          borderColor: moodMeta ? moodMeta.borderColor : 'var(--border-strong)',
                        }}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Color legend strictly on the bottom — zero emojis */}
      <div className="border-t border-[var(--border-hairline)] pt-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Mood colors
          </p>
          {filterMood && (
            <button
              type="button"
              onClick={() => setFilterMood(null)}
              className="font-mono text-[11px] text-[var(--accent-sage)] hover:underline"
            >
              Show all
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {MOOD_LIST.map((m) => {
            const active = filterMood === m.name;
            return (
              <button
                key={m.name}
                type="button"
                onClick={() => setFilterMood((prev) => (prev === m.name ? null : m.name))}
                aria-pressed={active}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                  active
                    ? 'border-[var(--text-primary)] bg-[var(--bg-paper-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-paper-solid)]/80 hover:border-[var(--border-strong)] hover:bg-[var(--bg-paper-soft)]'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-[3px] border border-black/20"
                  style={{ backgroundColor: m.color }}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium text-[var(--text-primary)] whitespace-nowrap">
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
