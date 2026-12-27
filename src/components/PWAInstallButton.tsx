import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

type BrowserHint = 'ios' | 'android-chrome' | 'samsung' | 'firefox' | 'desktop';

function detectBrowserHint(isIOS: boolean): BrowserHint {
  if (isIOS) return 'ios';
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('samsungbrowser')) return 'samsung';
  if (ua.includes('firefox') && ua.includes('android')) return 'firefox';
  if (ua.includes('android')) return 'android-chrome';
  return 'desktop';
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const browserHint = useMemo(() => detectBrowserHint(isIOS), [isIOS]);

  if (isInstalled) {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--accent-sage)] font-medium ${
          compact ? 'px-3 py-1.5 text-xs' : 'min-h-[44px] w-full justify-center px-4 py-2.5 text-sm'
        }`}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>Installed on this device</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(false);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-opacity hover:opacity-90 whitespace-nowrap ${
          isInstallable
            ? 'bg-[var(--accent-olive)] text-white dark:text-[#090909]'
            : 'border border-[var(--border-strong)] bg-[var(--bg-paper-soft)] text-[var(--text-primary)] hover:bg-[var(--accent-olive-soft)]'
        } ${compact ? 'px-3 py-1.5 text-xs' : 'min-h-[44px] w-full px-4 py-2.5 text-sm'}`}
      >
        {isInstallable ? (
          <Download className="h-4 w-4 shrink-0" />
        ) : (
          <Smartphone className="h-4 w-4 shrink-0" />
        )}
        <span>Install TheBook</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="paper-card w-full max-w-sm rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 id="pwa-install-title" className="font-serif text-xl font-medium text-[var(--text-primary)]">
                Install TheBook
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {browserHint === 'ios' ? (
              <ol className="list-decimal list-inside space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Launch <strong>TheBook</strong> from your home screen for full-screen mode.</li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                {browserHint === 'samsung' && (
                  <p>
                    In <strong>Samsung Internet</strong>: tap the menu button (<strong>≡</strong>) → <strong>Add page to</strong> → <strong>Home screen</strong>.
                  </p>
                )}
                {browserHint === 'firefox' && (
                  <p>
                    In <strong>Firefox Android</strong>: tap the menu (<strong>⋮</strong>) → <strong>Install</strong> or <strong>Add to Home screen</strong>.
                  </p>
                )}
                {(browserHint === 'android-chrome' || browserHint === 'desktop') && (
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Open your browser menu (<strong>⋮</strong> in Chrome or Edge).</li>
                    <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    <li>Confirm to place <strong>TheBook</strong> on your home screen.</li>
                  </ol>
                )}
                <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2 text-[12px] text-[var(--text-muted)]">
                  If you don&apos;t see an install option right now, ensure you&apos;re using HTTPS and try Chrome, Edge, Samsung Internet, or Firefox.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[44px] w-full rounded-xl bg-[var(--accent-olive)] py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
