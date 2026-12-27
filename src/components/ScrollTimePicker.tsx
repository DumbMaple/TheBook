import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, X } from 'lucide-react';
import { PAPER_EASE } from './MotionPrimitives';

import {
  format12HourLabel,
  parse24Hour,
  to24Hour,
  type TimeParts12,
} from '../utils/time';

export { format12HourLabel, parse24Hour, to24Hour, type TimeParts12 };

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const PERIODS: Array<'AM' | 'PM'> = ['AM', 'PM'];
const ITEM_HEIGHT = 36;

interface WheelColumnProps<T extends string | number> {
  label: string;
  items: T[];
  selectedValue: T;
  formatItem?: (item: T) => string;
  onSelect: (item: T) => void;
}

function WheelColumn<T extends string | number>({
  label,
  items,
  selectedValue,
  formatItem = (v) => String(v),
  onSelect,
}: WheelColumnProps<T>) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<number | null>(null);
  const programmaticRef = useRef(false);

  const selectedIndex = Math.max(0, items.indexOf(selectedValue));

  // Sync scroll position when opened or changed externally
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      programmaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: 'auto' });
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 60);
    }
  }, [selectedIndex]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || programmaticRef.current) return;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
      const next = items[idx];
      if (next !== selectedValue) {
        onSelect(next);
      }
      el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: 'smooth' });
    }, 70);
  }, [items, onSelect, selectedValue]);

  const handleClickItem = (item: T, idx: number) => {
    const el = scrollerRef.current;
    if (el) {
      programmaticRef.current = true;
      el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: 'smooth' });
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 220);
    }
    onSelect(item);
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, []);

  return (
    <div className="relative flex-1 min-w-0">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        role="listbox"
        aria-label={label}
        style={{
          scrollSnapType: 'y mandatory',
          paddingTop: `${ITEM_HEIGHT * 2}px`,
          paddingBottom: `${ITEM_HEIGHT * 2}px`,
          height: `${ITEM_HEIGHT * 5}px`,
        }}
        className="overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, idx) => {
          const active = item === selectedValue;
          return (
            <button
              key={String(item)}
              type="button"
              role="option"
              aria-selected={active}
              onClick={() => handleClickItem(item, idx)}
              style={{ height: `${ITEM_HEIGHT}px`, scrollSnapAlign: 'center' }}
              className={`w-full flex items-center justify-center font-mono tabular-nums text-sm transition-all select-none ${
                active
                  ? 'text-[var(--text-primary)] font-semibold scale-105'
                  : 'text-[var(--text-muted)] opacity-55 hover:opacity-85'
              }`}
            >
              {formatItem(item)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ScrollTimePicker({
  id,
  value,
  onChange,
  allowClear = false,
  placeholder = 'Set time',
  ariaLabel = 'Select time',
  className = '',
}: {
  id?: string;
  value: string;
  onChange: (nextHHmm: string) => void;
  allowClear?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const parts = parse24Hour(value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const updateParts = (patch: Partial<TimeParts12>) => {
    onChange(to24Hour({ ...parts, ...patch }));
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-mono tabular-nums transition-colors ${
          open
            ? 'border-[var(--accent-olive)] bg-[var(--bg-paper-soft)]'
            : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] hover:border-[var(--border-strong)]'
        } ${value ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}
      >
        <span className="truncate">{format12HourLabel(value, placeholder)}</span>
        <Clock className="h-4 w-4 shrink-0 text-[var(--accent-sage)]" aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: PAPER_EASE }}
            role="dialog"
            aria-label="Scroll time picker"
            className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-50 w-64 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] p-3 shadow-[0_18px_42px_rgba(0,0,0,0.38)]"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                Scroll to pick
              </span>
              <button
                type="button"
                aria-label="Close time picker"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Drum wheel container */}
            <div className="relative flex items-center gap-1 overflow-hidden rounded-xl bg-[var(--bg-paper-soft)]/55 px-1">
              {/* Center highlight band */}
              <div
                aria-hidden="true"
                style={{ height: `${ITEM_HEIGHT}px` }}
                className="pointer-events-none absolute inset-x-1.5 top-1/2 -translate-y-1/2 rounded-lg border border-[var(--accent-sage)]/35 bg-[var(--accent-olive-soft)]"
              />
              {/* Top & bottom fade masks */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[var(--bg-paper-solid)] via-[var(--bg-paper-solid)]/65 to-transparent z-10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[var(--bg-paper-solid)] via-[var(--bg-paper-solid)]/65 to-transparent z-10"
              />

              <WheelColumn
                label="Hour"
                items={HOURS}
                selectedValue={parts.hour12}
                formatItem={(h) => String(h).padStart(2, '0')}
                onSelect={(hour12) => updateParts({ hour12 })}
              />
              <span aria-hidden="true" className="font-mono text-sm font-semibold text-[var(--text-muted)]">
                :
              </span>
              <WheelColumn
                label="Minute"
                items={MINUTES}
                selectedValue={parts.minute}
                formatItem={(m) => String(m).padStart(2, '0')}
                onSelect={(minute) => updateParts({ minute })}
              />
              <WheelColumn
                label="AM or PM"
                items={PERIODS}
                selectedValue={parts.period}
                onSelect={(period) => updateParts({ period })}
              />
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              {allowClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  Clear
                </button>
              ) : (
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums pl-1">
                  {format12HourLabel(to24Hour(parts))}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!value) onChange(to24Hour(parts));
                  setOpen(false);
                }}
                className="rounded-lg bg-[var(--accent-olive)] px-4 py-1.5 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90"
              >
                Done
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
