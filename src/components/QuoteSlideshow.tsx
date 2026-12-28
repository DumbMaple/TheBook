import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getDailyQuotes, msUntilNextMidnight, todayISO } from '../utils/planner';
import { HeartDoodle, MoonStarsDoodle, PaperPlaneDoodle } from './Doodles';

const SLIDE_INTERVAL_MS = 6500;
const SLIDE_EASE = [0.22, 1, 0.36, 1] as const;
const LIKED_QUOTES_KEY = 'the_book_liked_quotes_v1';

function readLikedQuotes(): string[] {
  try {
    const raw = localStorage.getItem(LIKED_QUOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLikedQuotes(list: string[]): void {
  try {
    localStorage.setItem(LIKED_QUOTES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function QuoteSlideshow() {
  const [dateKey, setDateKey] = useState(() => todayISO());
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [likedQuotes, setLikedQuotes] = useState<string[]>(() => readLikedQuotes());

  // Automatically renew the quote deck at exact local midnight (12:00 AM) and when returning to the tab
  useEffect(() => {
    let midnightTimer: number;

    const scheduleMidnightRefresh = () => {
      const waitMs = msUntilNextMidnight(new Date());
      midnightTimer = window.setTimeout(() => {
        const nextKey = todayISO();
        setDateKey(nextKey);
        setActiveIndex(0);
        setDirection(1);
        scheduleMidnightRefresh();
      }, waitMs);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const nowKey = todayISO();
        setDateKey((prev) => {
          if (prev !== nowKey) {
            setActiveIndex(0);
            setDirection(1);
          }
          return nowKey;
        });
      }
    };

    scheduleMidnightRefresh();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const quotes = useMemo(() => getDailyQuotes(dateKey, 5), [dateKey]);
  const safeIndex = activeIndex % quotes.length;
  const currentQuote = quotes[safeIndex];
  const isLiked = likedQuotes.includes(currentQuote.text);

  const toggleLikeQuote = () => {
    setLikedQuotes((prev) => {
      const next = prev.includes(currentQuote.text)
        ? prev.filter((q) => q !== currentQuote.text)
        : [...prev, currentQuote.text];
      writeLikedQuotes(next);
      return next;
    });
  };

  // Auto-advance slideshow smoothly while not hovered/paused
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % quotes.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [safeIndex, paused, quotes.length, dateKey]);

  const goTo = (nextIdx: number, dir: 1 | -1) => {
    setDirection(dir);
    setActiveIndex((nextIdx + quotes.length) % quotes.length);
  };

  return (
    <div
      className="paper-card relative flex h-full flex-col justify-between rounded-3xl p-5 sm:p-7 overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Daily motivational quote slideshow"
    >
      {/* Top header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[12px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
            Daily notes
          </span>
          <span className="h-1 w-1 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
          <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
            {String(safeIndex + 1).padStart(2, '0')} / {String(quotes.length).padStart(2, '0')}
          </span>
        </div>
        <MoonStarsDoodle className="h-11 w-11 text-[var(--accent-sage)] shrink-0" />
      </div>

      {/* Smooth crossfade + glide quote stage */}
      <div className="relative mt-3 sm:mt-4 min-h-[104px] sm:min-h-[118px] flex items-center">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={`${dateKey}-${safeIndex}`}
            custom={direction}
            initial={{ opacity: 0, x: direction > 0 ? 28 : -28, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: direction > 0 ? -24 : 24, scale: 0.985 }}
            transition={{ duration: 0.52, ease: SLIDE_EASE }}
            className="w-full"
          >
            <blockquote className="font-serif text-xl sm:text-2xl italic leading-relaxed text-[var(--text-primary)]">
              &ldquo;{currentQuote.text}&rdquo;
            </blockquote>
            <p className="mt-3 font-mono text-xs text-[var(--text-muted)]">
              — {currentQuote.author}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Smooth auto-advance progress bar */}
      <div className="mt-4 h-[2px] w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
        <motion.div
          key={`${dateKey}-${safeIndex}-${paused ? 'paused' : 'play'}`}
          initial={{ scaleX: paused ? 0 : 0 }}
          animate={{ scaleX: paused ? 0 : 1 }}
          transition={{ duration: paused ? 0.15 : SLIDE_INTERVAL_MS / 1000, ease: 'linear' }}
          style={{ transformOrigin: 'left center' }}
          className="h-full w-full rounded-full bg-[var(--accent-sage)]"
        />
      </div>

      {/* Controls + midnight renewal label + doodles */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(safeIndex - 1, -1)}
            aria-label="Previous quote"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center gap-1.5 px-1" role="tablist" aria-label="Select quote slide">
            {quotes.map((q, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={`${dateKey}-dot-${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show quote ${idx + 1}: ${q.author}`}
                  onClick={() => goTo(idx, idx >= safeIndex ? 1 : -1)}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    active
                      ? 'w-5 bg-[var(--accent-sage)]'
                      : 'w-1.5 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => goTo(safeIndex + 1, 1)}
            aria-label="Next quote"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-[var(--accent-sage)]">
          <span className="hidden sm:inline font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Renews 12am
          </span>
          <motion.button
            type="button"
            data-tour="home-quote-heart"
            whileTap={{ scale: 0.85 }}
            onClick={toggleLikeQuote}
            aria-pressed={isLiked}
            aria-label={isLiked ? 'Unlike quote' : 'Like quote'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-paper-soft)] ${
              isLiked ? 'text-[#e05252]' : 'text-[var(--accent-sage)]'
            }`}
          >
            <HeartDoodle className="h-4 w-4" filled={isLiked} />
          </motion.button>
          <PaperPlaneDoodle className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}
