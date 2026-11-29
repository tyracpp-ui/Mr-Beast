import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useIsCompactViewport(): boolean {
  const [compact, setCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return compact;
}

const SPRING_CONFIG = {
  stiffness: 115,
  damping: 26,
  mass: 0.36,
};

export type RevealVariant = 'fade-up' | 'image-scale' | 'stage' | 'step';

export interface ScrollRevealProps {
  children: ReactNode;
  variant?: RevealVariant;
  delayMs?: number;
  className?: string;
  threshold?: number;
}

/**
 * Viewport-triggered reveal using IntersectionObserver (fires once, never replays).
 * Uses GPU-composited transform & opacity and immediately disables motion when
 * prefers-reduced-motion is enabled.
 */
export function ScrollReveal({
  children,
  variant = 'fade-up',
  delayMs = 0,
  className = '',
  threshold = 0.12,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (visible) return;
    if (prefersReducedMotion()) {
      setVisible(true);
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold,
        rootMargin: '0px 0px -36px 0px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [visible, threshold]);

  const style: CSSProperties | undefined =
    delayMs > 0 && !prefersReducedMotion()
      ? { transitionDelay: `${delayMs}ms` }
      : undefined;

  return (
    <div
      ref={ref}
      data-reveal-variant={variant}
      style={style}
      className={`sq-reveal ${visible ? 'sq-reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

export type ParallaxDepthKind = 'bg' | 'illustration' | 'foreground';

export interface ScrollDepthLayerProps {
  children: ReactNode;
  /**
   * 3-layer parallax hierarchy:
   * - bg: Layer 1 (slow background decorative drift)
   * - illustration: Layer 2 (medium cartoon illustration upward glide + subtle scale)
   * - foreground: Layer 3 (faster independent floating UI cards & badges)
   */
  layer?: ParallaxDepthKind;
  /**
   * - hero: starts at rest (y=0, scale=1) at top of page and moves smoothly as user scrolls down
   * - section: glides bidirectionally across the viewport as user scrolls down and up
   */
  mode?: 'section' | 'hero';
  /** Optional fine-tuning multiplier (default 1). */
  intensity?: number;
  /** Enable subtle 1 -> 1.04 scale response during scroll (default true for illustration layer). */
  enableScale?: boolean;
  className?: string;
}

/**
 * Zero-re-render GPU-composited scroll-reactive parallax layer powered by Motion's
 * useScroll + useSpring + useTransform. Smoothly reverses on scroll-up, scales down
 * intensity on mobile viewports, and disables motion under prefers-reduced-motion.
 */
export function ScrollDepthLayer({
  children,
  layer = 'illustration',
  mode = 'section',
  intensity = 1,
  enableScale,
  className = '',
}: ScrollDepthLayerProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const isCompact = useIsCompactViewport();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: mode === 'hero' ? ['start start', 'end start'] : ['start end', 'end start'],
  });

  const smoothProgress = useSpring(scrollYProgress, SPRING_CONFIG);
  const mobileFactor = isCompact ? 0.38 : 1;
  const activeFactor = reducedMotion ? 0 : mobileFactor * intensity;

  let yStart = 0;
  let yEnd = 0;

  if (mode === 'hero') {
    if (layer === 'bg') {
      yStart = 0;
      yEnd = 16 * activeFactor;
    } else if (layer === 'foreground') {
      yStart = 0;
      yEnd = -26 * activeFactor;
    } else {
      yStart = 0;
      yEnd = -18 * activeFactor;
    }
  } else if (layer === 'bg') {
    // Layer 1: slow atmospheric counter-drift
    yStart = -10 * activeFactor;
    yEnd = 12 * activeFactor;
  } else if (layer === 'foreground') {
    // Layer 3: faster independent upward float
    yStart = 18 * activeFactor;
    yEnd = -22 * activeFactor;
  } else {
    // Layer 2: medium upward glide for cartoon illustrations
    yStart = 12 * activeFactor;
    yEnd = -16 * activeFactor;
  }

  const shouldScale = enableScale ?? layer === 'illustration';
  const maxScale =
    shouldScale && !reducedMotion
      ? 1 + (isCompact ? 0.018 : 0.038) * Math.min(1.15, intensity)
      : 1;

  const y = useTransform(smoothProgress, [0, 1], [yStart, yEnd]);
  const scale = useTransform(
    smoothProgress,
    mode === 'hero' ? [0, 0.75, 1] : [0, 0.5, 1],
    mode === 'hero' ? [1, maxScale, maxScale] : [1, 1 + (maxScale - 1) * 0.55, maxScale]
  );

  if (reducedMotion) {
    return (
      <div ref={ref} className={`relative ${className}`}>
        {children}
      </div>
    );
  }

  return (
    <div ref={ref} className={`relative ${className}`}>
      <motion.div
        style={{ y, scale }}
        className="w-full will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}

export interface ParallaxFrameProps {
  children: ReactNode;
  /** Maximum vertical shift in pixels (kept subtle, e.g. 10–22px). */
  strength?: number;
  mode?: 'section' | 'hero';
  className?: string;
}

/**
 * Smooth spring-interpolated GPU parallax container with zero React re-renders during scroll.
 */
export function ParallaxFrame({
  children,
  strength = 14,
  mode = 'section',
  className = '',
}: ParallaxFrameProps) {
  const intensity = Math.max(0.4, Math.min(1.6, strength / 14));
  return (
    <ScrollDepthLayer
      layer="illustration"
      mode={mode}
      intensity={intensity}
      enableScale={false}
      className={className}
    >
      {children}
    </ScrollDepthLayer>
  );
}

export interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Smooth viewport-triggered count-up for genuine, live numeric values.
 * Triggers once when entering the viewport and respects prefers-reduced-motion.
 */
export function AnimatedCounter({
  value,
  suffix = '',
  durationMs = 850,
  className = '',
}: AnimatedCounterProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [displayValue, setDisplayValue] = useState<number>(() =>
    prefersReducedMotion() ? value : 0
  );
  const hasAnimatedRef = useRef<boolean>(prefersReducedMotion());

  useEffect(() => {
    if (prefersReducedMotion()) {
      setDisplayValue(value);
      hasAnimatedRef.current = true;
      return;
    }

    if (hasAnimatedRef.current) {
      setDisplayValue(value);
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setDisplayValue(value);
      hasAnimatedRef.current = true;
      return;
    }

    let rafId = 0;

    const runCount = () => {
      hasAnimatedRef.current = true;
      const startTime = performance.now();
      const target = Math.max(0, Math.round(value));

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayValue(Math.round(target * eased));
        if (progress < 1) {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      rafId = window.requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            observer.disconnect();
            runCount();
            break;
          }
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [value, durationMs]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {displayValue}
      {suffix}
    </span>
  );
}
