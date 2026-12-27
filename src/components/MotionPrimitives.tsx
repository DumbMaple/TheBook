import React, { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';

export const PAPER_EASE = [0.22, 1, 0.36, 1] as const;

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

/** Sleek scroll progress line pinned across the very top of the viewport. */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 200,
    damping: 32,
    restDelta: 0.002,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className="pointer-events-none fixed top-0 left-0 right-0 z-50 h-[3px] bg-gradient-to-r from-[#1d2b49] via-[#38507d] to-[#c7a08d] dark:from-[#d9c598] dark:via-[#f5f2eb] dark:to-[#93a8cf]"
    />
  );
}

/**
 * Smooth, lightweight scroll-linked reveal using direct GPU transform/opacity interpolation
 * (no per-card physics spring loop fighting frame rate).
 */
export function ScrollReveal({
  id,
  children,
  className = '',
  delay = 0,
  y = 18,
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const isDesktop = useIsDesktop();
  const ref = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });

  const shiftY = useTransform(scrollYProgress, [0, 0.28, 0.76, 1], [y, 0, 0, -Math.round(y * 0.35)]);
  const opacity = useTransform(scrollYProgress, [0, 0.12, 0.9, 1], [0.78, 1, 1, 0.92]);

  if (!isDesktop) {
    return (
      <div id={id} ref={ref} className={className}>
        {children}
      </div>
    );
  }

  return (
    <div id={id} ref={ref} className={className}>
      <motion.div
        initial={{ opacity: 0.85, y: Math.min(14, y) }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, delay, ease: PAPER_EASE }}
      >
        <motion.div style={{ y: shiftY, opacity }}>
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
}

/**
 * Smooth scroll-linked parallax drift measuring an outer un-transformed wrapper
 * to prevent transform-feedback jitter during scroll.
 * Disabled below md (768px) so stacked mobile cards never compress or overlap.
 */
export function ParallaxShift({
  children,
  className = '',
  offset = 20,
  xOffset = 0,
  rotateRange = 0,
}: {
  children: React.ReactNode;
  className?: string;
  offset?: number;
  xOffset?: number;
  rotateRange?: number;
}) {
  const isDesktop = useIsDesktop();
  const ref = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [offset, -offset]);
  const x = useTransform(scrollYProgress, [0, 1], [-xOffset, xOffset]);
  const rotate = useTransform(scrollYProgress, [0, 1], [-rotateRange, rotateRange]);

  if (!isDesktop) {
    return (
      <div ref={ref} className={className}>
        {children}
      </div>
    );
  }

  return (
    <div ref={ref} className={className}>
      <motion.div style={rotateRange ? { y, x, rotate } : { y, x }}>
        {children}
      </motion.div>
    </div>
  );
}

export function PageShellTransition({
  children,
  viewKey,
}: {
  children: React.ReactNode;
  viewKey: string;
}) {
  return (
    <motion.div
      key={viewKey}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.24, ease: PAPER_EASE }}
      className="w-full"
    >
      {children}
    </motion.div>
  );
}
