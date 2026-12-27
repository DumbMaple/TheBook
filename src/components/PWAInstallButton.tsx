import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

type DeviceGuide =
  | 'windows-desktop'
  | 'macos-desktop'
  | 'linux-desktop'
  | 'android-chrome'
  | 'android-samsung'
  | 'android-firefox'
  | 'ios-safari';

function detectDeviceGuide(isIOS: boolean): DeviceGuide {
  if (typeof navigator === 'undefined') return 'windows-desktop';
  const ua = navigator.userAgent.toLowerCase();
  const isIpadOS =
    /macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;

  if (isIOS || isIpadOS || /iphone|ipad|ipod/.test(ua)) return 'ios-safari';
  if (/android/.test(ua)) {
    if (ua.includes('samsungbrowser')) return 'android-samsung';
    if (ua.includes('firefox')) return 'android-firefox';
    return 'android-chrome';
  }
  if (/win/.test(ua)) return 'windows-desktop';
  if (/macintosh|mac os x/.test(ua)) return 'macos-desktop';
  return 'linux-desktop';
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const guide = useMemo(() => detectDeviceGuide(isIOS), [isIOS]);
  const isMobileGuide =
    guide === 'ios-safari' ||
    guide === 'android-chrome' ||
    guide === 'android-samsung' ||
    guide === 'android-firefox';

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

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
      await install();
      return;
    }
    setShowGuide(true);
  };

  const modal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
          >
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 id="pwa-install-title" className="font-serif text-xl font-medium text-[var(--text-primary)]">
                  Install TheBook
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {guide === 'windows-desktop' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Windows Desktop
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Open this site in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>.</li>
                    <li>Click the <strong>Install icon</strong> on the right side of the address bar.</li>
                    <li>Or open the browser menu (<strong>⋮</strong> in Chrome, <strong>⋯</strong> in Edge) → <strong>Apps</strong> → <strong>Install TheBook</strong>.</li>
                  </ol>
                </div>
              )}

              {guide === 'macos-desktop' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    macOS Desktop
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>In <strong>Safari</strong> (macOS Sonoma+): choose <strong>File → Add to Dock…</strong>.</li>
                    <li>In <strong>Chrome</strong> or <strong>Edge</strong>: click the <strong>Install icon</strong> in the right side of the address bar.</li>
                    <li>Launch <strong>TheBook</strong> directly from your Dock or Applications folder.</li>
                  </ol>
                </div>
              )}

              {guide === 'linux-desktop' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Desktop Browser
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Open this site in <strong>Chrome</strong>, <strong>Chromium</strong>, or <strong>Edge</strong>.</li>
                    <li>Click the <strong>Install icon</strong> in the address bar (or menu → <strong>Save and share → Install page as app</strong>).</li>
                  </ol>
                </div>
              )}

              {guide === 'ios-safari' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    iPhone / iPad (Safari)
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> to open <strong>TheBook</strong> full-screen.</li>
                  </ol>
                </div>
              )}

              {guide === 'android-chrome' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Android (Chrome / Edge)
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Tap the browser menu (<strong>⋮</strong>) in the top-right corner.</li>
                    <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    <li>Confirm to place <strong>TheBook</strong> on your home screen.</li>
                  </ol>
                </div>
              )}

              {guide === 'android-samsung' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Android (Samsung Internet)
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Tap the menu button (<strong>≡</strong>) at the bottom right.</li>
                    <li>Choose <strong>Add page to</strong> → <strong>Home screen</strong>.</li>
                    <li>Confirm to add <strong>TheBook</strong>.</li>
                  </ol>
                </div>
              )}

              {guide === 'android-firefox' && (
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                    Android (Firefox)
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>Tap the menu button (<strong>⋮</strong>).</li>
                    <li>Select <strong>Install</strong> or <strong>Add to Home screen</strong>.</li>
                  </ol>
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
          </div>,
          document.body,
        )
      : null;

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
        {isInstallable || !isMobileGuide ? (
          <Download className="h-4 w-4 shrink-0" />
        ) : (
          <Smartphone className="h-4 w-4 shrink-0" />
        )}
        <span>Install TheBook</span>
      </button>
      {modal}
    </>
  );
}
