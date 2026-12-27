import { useCallback, useEffect, useRef, useState } from 'react';
import type { NavSection } from '../types';

export type OverlayId =
  | 'more'
  | 'task-modal'
  | 'confirm-delete'
  | 'notifications'
  | 'calendar-day'
  | 'integration-manage'
  | 'spotify-settings';

interface NavHistoryState {
  tbNav: true;
  section: NavSection;
  overlay: OverlayId | null;
}

const VALID_SECTIONS = new Set<NavSection>([
  'home',
  'tasks',
  'diary',
  'companion',
  'calendar',
  'screentime',
  'spotify',
  'strava',
  'insights',
  'settings',
]);

function isAuthOrCallbackUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname || '';
  if (path.startsWith('/auth/callback')) return true;
  const params = new URLSearchParams(window.location.search);
  return Boolean(params.get('oobCode') || params.get('mode'));
}

function readInitialSection(): NavSection {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#/, '').split('?')[0].trim() as NavSection;
  return VALID_SECTIONS.has(raw) ? raw : 'home';
}

function isNavHistoryState(state: unknown): state is NavHistoryState {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { tbNav?: unknown }).tbNav === true &&
    VALID_SECTIONS.has((state as { section?: NavSection }).section as NavSection)
  );
}

/**
 * Lightweight browser History API manager for mobile Back button support.
 * Handles internal sections (#home..#settings) and modal/sheet overlays without
 * adding React Router or trapping users on #home.
 */
export function useNavigationHistory(onOverlaySync: (overlay: OverlayId | null) => void) {
  const [section, setSection] = useState<NavSection>(() => readInitialSection());
  const sectionRef = useRef<NavSection>(section);
  sectionRef.current = section;

  const onOverlaySyncRef = useRef(onOverlaySync);
  onOverlaySyncRef.current = onOverlaySync;

  useEffect(() => {
    if (typeof window === 'undefined' || isAuthOrCallbackUrl()) return;

    const initialSection = readInitialSection();
    setSection(initialSection);
    sectionRef.current = initialSection;

    if (!isNavHistoryState(window.history.state)) {
      const hash = `#${initialSection}`;
      window.history.replaceState(
        { tbNav: true, section: initialSection, overlay: null } satisfies NavHistoryState,
        '',
        hash,
      );
    }

    const handlePopState = (event: PopStateEvent) => {
      if (isAuthOrCallbackUrl()) return;
      const state = event.state;
      if (isNavHistoryState(state)) {
        setSection(state.section);
        sectionRef.current = state.section;
        onOverlaySyncRef.current(state.overlay ?? null);
      } else {
        const fallbackSection = readInitialSection();
        setSection(fallbackSection);
        sectionRef.current = fallbackSection;
        onOverlaySyncRef.current(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = useCallback((next: NavSection) => {
    if (typeof window === 'undefined' || isAuthOrCallbackUrl()) {
      setSection(next);
      return;
    }

    const currentState = window.history.state;
    const hasOverlayOpen = isNavHistoryState(currentState) && currentState.overlay !== null;

    if (next === sectionRef.current) {
      if (hasOverlayOpen) {
        onOverlaySyncRef.current(null);
        window.history.replaceState(
          { tbNav: true, section: next, overlay: null } satisfies NavHistoryState,
          '',
          `#${next}`,
        );
      }
      return;
    }

    onOverlaySyncRef.current(null);
    setSection(next);
    sectionRef.current = next;

    const nextState: NavHistoryState = { tbNav: true, section: next, overlay: null };
    if (hasOverlayOpen) {
      window.history.replaceState(nextState, '', `#${next}`);
    } else {
      window.history.pushState(nextState, '', `#${next}`);
    }
  }, []);

  const pushOverlay = useCallback((overlay: OverlayId) => {
    if (typeof window === 'undefined' || isAuthOrCallbackUrl()) return;
    const currentState = window.history.state;
    if (isNavHistoryState(currentState) && currentState.overlay === overlay) return;
    window.history.pushState(
      { tbNav: true, section: sectionRef.current, overlay } satisfies NavHistoryState,
      '',
      `#${sectionRef.current}`,
    );
  }, []);

  const closeOverlay = useCallback((overlay: OverlayId) => {
    onOverlaySyncRef.current(null);
    if (typeof window === 'undefined' || isAuthOrCallbackUrl()) return;
    const currentState = window.history.state;
    if (isNavHistoryState(currentState) && currentState.overlay === overlay) {
      window.history.back();
    }
  }, []);

  return { section, navigateTo, pushOverlay, closeOverlay };
}
