import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { todayISO } from '../utils/planner';

const DISMISS_KEY = 'the_book_install_popup_dismissed_v1';

export function isInstallPopupDismissedToday(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === todayISO();
  } catch {
    return false;
  }
}

export function dismissInstallPopupToday(): void {
  try {
    localStorage.setItem(DISMISS_KEY, todayISO());
  } catch {
    // Ignore storage errors gracefully
  }
}

type PlatformKind = 'ios' | 'android' | 'desktop';

function detectPlatform(isIOS: boolean): PlatformKind {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  const isIpadOS =
    /macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  if (isIOS || isIpadOS || /iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

export function InstallFirstPopup({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const platform = useMemo(() => detectPlatform(isIOS), [isIOS]);

  useEffect(() => {
    if (open && isInstalled) {
      onClose();
    }
  }, [open, isInstalled, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissInstallPopupToday();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || isInstalled || typeof document === 'undefined') return null;

  const handleInstall = async () => {
    setInstalling(true);
    try {
      const accepted = await install();
      if (accepted) {
        onClose();
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDismiss = () => {
    dismissInstallPopupToday();
    onClose();
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="install-first-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-first-title"
        className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleDismiss();
        }}
      >
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.22 }}
          className="paper-card relative w-full max-w-md rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                <BellRing className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="install-first-title"
                  className="font-serif text-2xl font-medium text-[var(--text-primary)] leading-tight"
                >
                  Install TheBook
                </h2>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                  Recommended first step
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close install prompt"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Install on your Home Screen so task notifications reach you outside the app.
          </p>

          {!isInstallable && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 space-y-2.5">
              {platform === 'ios' ? (
                <>
                  <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-sage)]">
                    <Smartphone className="h-3.5 w-3.5" /> iPhone / iPad (Safari)
                  </p>
                  <ol className="space-y-1.5 text-[13px] text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">1</span>
                      <span>Tap <Share className="inline h-3.5 w-3.5 mx-0.5 -mt-0.5" /> <strong>Share</strong> in Safari.</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">2</span>
                      <span>Choose <strong>Add to Home Screen</strong>.</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">3</span>
                      <span>Tap <strong>Add</strong> and open TheBook from there.</span>
                    </li>
                  </ol>
                </>
              ) : platform === 'android' ? (
                <>
                  <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-sage)]">
                    <Smartphone className="h-3.5 w-3.5" /> Android Browser
                  </p>
                  <ol className="space-y-1.5 text-[13px] text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">1</span>
                      <span>Tap <MoreVertical className="inline h-3.5 w-3.5 -mt-0.5" /> in the top-right corner.</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">2</span>
                      <span>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">3</span>
                      <span>Confirm to launch TheBook as an app.</span>
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--accent-sage)]">
                    <Download className="h-3.5 w-3.5" /> Desktop Browser
                  </p>
                  <ol className="space-y-1.5 text-[13px] text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">1</span>
                      <span>Click the <strong>Install</strong> icon in your address bar.</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">2</span>
                      <span>Or open the browser menu (<MoreVertical className="inline h-3.5 w-3.5 -mt-0.5" />) → <strong>Install TheBook</strong>.</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] font-mono text-[11px] text-[var(--accent-sage)]">3</span>
                      <span>Confirm to keep task alerts active outside the tab.</span>
                    </li>
                  </ol>
                </>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            {isInstallable ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstall()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 disabled:opacity-60"
              >
                <Download className="h-4 w-4" />
                {installing ? 'Opening installer...' : 'Install TheBook'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-[46px] w-full rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90"
              >
                Got it
              </button>
            )}

            <button
              type="button"
              onClick={handleDismiss}
              className="min-h-[40px] w-full rounded-xl px-4 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              {isInstallable ? 'Maybe later · Continue in browser' : 'Continue in browser'}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
