import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { useRef } from 'react';

const BG_SPRING = {
  stiffness: 95,
  damping: 28,
  mass: 0.45,
};

const HERO_PARTICLES = [
  { top: '14%', left: '12%', size: 4, color: 'var(--sq-accent)', delay: '0s' },
  { top: '26%', left: '78%', size: 5, color: 'var(--sq-accent-2)', delay: '1.6s' },
  { top: '62%', left: '18%', size: 3.5, color: 'var(--sq-accent-2)', delay: '2.8s' },
  { top: '74%', left: '84%', size: 4, color: 'var(--sq-accent)', delay: '0.9s' },
  { top: '42%', left: '54%', size: 3, color: 'var(--sq-accent)', delay: '3.4s' },
];

/**
 * Cinematic orbital geometry, dynamic perspective grid, flowing gradient ribbons,
 * glowing connected nodes, and lightweight floating particles synchronized across
 * Obsidian Noir (default), Emerald Luxe, and Bharat Heritage themes.
 */

export function HeroIndianDecorations() {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end start'],
  });
  const smooth = useSpring(scrollYProgress, BG_SPRING);
  const auraY = useTransform(smooth, [0, 1], [0, 26]);
  const orbitY = useTransform(smooth, [0, 1], [0, -18]);
  const ringY = useTransform(smooth, [0, 1], [0, 14]);

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none sq-decor-enter"
      aria-hidden="true"
    >
      {/* Dynamic Radial-Masked Perspective Grid */}
      <div className="sq-cinema-grid absolute inset-0 opacity-90" />

      {/* Subtle Heritage Jali Lattice Overlay (visible only in Bharat Heritage theme) */}
      <div className="sq-heritage-jali-overlay absolute inset-0" />

      {/* Layer 1A: Ambient Lavender & Emerald Radial Blooms */}
      <motion.div
        style={reducedMotion ? undefined : { y: auraY }}
        className="absolute inset-0 will-change-transform"
      >
        <div className="sq-lavender-aura -top-44 left-1/2 -translate-x-1/2 h-[540px] w-[780px]" />
        <div className="sq-emerald-aura top-28 -right-28 h-[460px] w-[460px]" />
        <div className="sq-lavender-aura -bottom-44 -left-32 h-[420px] w-[520px] opacity-30" />
      </motion.div>

      {/* Layer 1B: Sweeping Orbital Arcs, Flowing Gradient Ribbon & Connected Nodes */}
      <motion.svg
        style={reducedMotion ? undefined : { y: orbitY }}
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-[0.46] will-change-transform"
      >
        <defs>
          <linearGradient id="sqOrbitStrokePrimary" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--sq-decor-saffron)" stopOpacity="0.52" />
            <stop offset="50%" stopColor="var(--sq-decor-gold)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--sq-decor-green)" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id="sqOrbitStrokeSoft" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--sq-decor-green)" stopOpacity="0.34" />
            <stop offset="55%" stopColor="var(--sq-decor-saffron)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--sq-decor-saffron)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="sqHeroRibbonGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--sq-decor-saffron)" stopOpacity="0" />
            <stop offset="30%" stopColor="var(--sq-decor-saffron)" stopOpacity="0.38" />
            <stop offset="72%" stopColor="var(--sq-decor-green)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--sq-decor-green)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Sweeping Large Orbital Ellipses */}
        <ellipse
          cx="760"
          cy="410"
          rx="680"
          ry="330"
          transform="rotate(-11 760 410)"
          stroke="url(#sqOrbitStrokePrimary)"
          strokeWidth="1"
        />
        <ellipse
          cx="760"
          cy="410"
          rx="510"
          ry="245"
          transform="rotate(9 760 410)"
          stroke="url(#sqOrbitStrokeSoft)"
          strokeWidth="0.9"
          strokeDasharray="4 8"
        />

        {/* Flowing Gradient Ribbon Waves */}
        <path
          d="M-60 710 Q 460 520 960 660 T 1520 500"
          stroke="url(#sqHeroRibbonGrad)"
          strokeWidth="2.2"
        />
        <path
          d="M-40 742 Q 480 560 980 692 T 1520 542"
          stroke="url(#sqOrbitStrokeSoft)"
          strokeWidth="0.9"
          strokeDasharray="5 9"
        />

        {/* Connected Glowing Constellation Nodes */}
        <line x1="1185" y1="240" x2="1040" y2="355" stroke="url(#sqOrbitStrokePrimary)" strokeWidth="0.8" />
        <line x1="245" y1="560" x2="390" y2="620" stroke="url(#sqOrbitStrokeSoft)" strokeWidth="0.8" />
        <circle cx="1185" cy="240" r="3.5" fill="var(--sq-decor-saffron)" opacity="0.7" />
        <circle cx="1040" cy="355" r="2.5" fill="var(--sq-decor-green)" opacity="0.65" />
        <circle cx="245" cy="560" r="3" fill="var(--sq-decor-green)" opacity="0.65" />
        <circle cx="390" cy="620" r="2.2" fill="var(--sq-decor-saffron)" opacity="0.55" />
      </motion.svg>

      {/* Layer 1C: Slowly Rotating Architectural Ring — Top Left */}
      <motion.div
        style={reducedMotion ? undefined : { y: ringY }}
        className="absolute -top-28 -left-24 h-[300px] w-[300px] sm:h-[380px] sm:w-[380px] will-change-transform"
      >
        <svg
          viewBox="0 0 320 320"
          fill="none"
          className="sq-decor-spin h-full w-full opacity-[var(--sq-decor-opacity)]"
        >
          <circle
            cx="160"
            cy="160"
            r="142"
            stroke="var(--sq-decor-saffron)"
            strokeWidth="0.9"
            strokeDasharray="3 9"
          />
          <circle
            cx="160"
            cy="160"
            r="104"
            stroke="var(--sq-decor-gold)"
            strokeWidth="0.8"
            opacity="0.7"
          />
          <circle
            cx="160"
            cy="160"
            r="64"
            stroke="var(--sq-decor-green)"
            strokeWidth="0.75"
            strokeDasharray="2 7"
          />
        </svg>
      </motion.div>

      {/* Lightweight Ambient Micro-Particles */}
      {HERO_PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="sq-particle hidden sm:block"
          style={{
            top: p.top,
            left: p.left,
            width: `${p.size}px`,
            height: `${p.size}px`,
            backgroundColor: p.color,
            animationDelay: p.delay,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Layer 1 floating orbital rings + flowing ribbon + emerging lavender glow behind
 * rounded obsidian panels or showcase stages.
 */
export function SectionOrbitalBackdrop({
  align = 'center',
  className = '',
}: {
  align?: 'center' | 'left' | 'right';
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const smooth = useSpring(scrollYProgress, BG_SPRING);
  const auraY = useTransform(smooth, [0, 1], [-14, 16]);
  const curveY = useTransform(smooth, [0, 1], [12, -14]);

  const glowPos =
    align === 'left'
      ? '-top-24 -left-20'
      : align === 'right'
        ? '-top-24 -right-20'
        : '-top-24 left-1/2 -translate-x-1/2';

  return (
    <div
      ref={ref}
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden select-none ${className}`}
      aria-hidden="true"
    >
      <div className="sq-cinema-grid absolute inset-0 opacity-60" />

      <motion.div
        style={reducedMotion ? undefined : { y: auraY }}
        className="absolute inset-0 will-change-transform"
      >
        <div className={`sq-lavender-aura ${glowPos} h-[420px] w-[680px]`} />
        <div className="sq-emerald-aura -bottom-28 right-[12%] h-[340px] w-[420px]" />
      </motion.div>

      <motion.svg
        style={reducedMotion ? undefined : { y: curveY }}
        viewBox="0 0 1200 540"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-[0.34] will-change-transform"
      >
        <path
          d="M-80 420 C 260 120, 880 120, 1280 420"
          stroke="var(--sq-decor-saffron)"
          strokeWidth="1"
        />
        <path
          d="M-40 480 C 320 210, 860 210, 1240 480"
          stroke="var(--sq-decor-green)"
          strokeWidth="0.85"
          strokeDasharray="4 9"
        />
        <circle cx="340" cy="212" r="3" fill="var(--sq-decor-saffron)" opacity="0.6" />
        <circle cx="860" cy="212" r="3" fill="var(--sq-decor-green)" opacity="0.6" />
      </motion.svg>
    </div>
  );
}

export function ShowcaseIndianDecorations() {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end start'],
  });
  const smooth = useSpring(scrollYProgress, BG_SPRING);
  const glowY = useTransform(smooth, [0, 1], [0, 18]);
  const ringY = useTransform(smooth, [0, 1], [0, -14]);

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute -inset-6 sm:-inset-10 z-0 select-none sq-decor-enter"
      aria-hidden="true"
    >
      {/* Layer 1: Emerging Lavender & Emerald Glow Behind 3D Digital Token Stack */}
      <motion.div
        style={reducedMotion ? undefined : { y: glowY }}
        className="absolute inset-0 will-change-transform"
      >
        <div className="sq-lavender-aura top-4 left-1/2 -translate-x-1/2 h-[340px] w-[380px]" />
        <div className="sq-emerald-aura bottom-2 right-0 h-[240px] w-[260px]" />
      </motion.div>

      {/* Layer 1: Thin Concentric Orbital Rings & Connected Nodes Framing the 3D Pass */}
      <motion.div
        style={reducedMotion ? undefined : { y: ringY }}
        className="absolute -top-6 -right-8 h-[320px] w-[320px] sm:h-[420px] sm:w-[420px] will-change-transform"
      >
        <svg
          viewBox="0 0 460 460"
          fill="none"
          className="sq-decor-spin-reverse h-full w-full opacity-40"
        >
          <circle
            cx="230"
            cy="230"
            r="204"
            stroke="var(--sq-decor-saffron)"
            strokeWidth="0.9"
            strokeDasharray="4 8"
          />
          <circle cx="230" cy="230" r="158" stroke="var(--sq-decor-green)" strokeWidth="0.8" opacity="0.7" />
          <circle cx="230" cy="26" r="3.5" fill="var(--sq-decor-saffron)" opacity="0.8" />
          <circle cx="388" cy="230" r="3" fill="var(--sq-decor-green)" opacity="0.8" />
        </svg>
      </motion.div>
    </div>
  );
}

/**
 * Minimal luminous orbital divider between editorial sections.
 */
export function IndianLotusDivider({ className = '' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center gap-4 select-none ${className}`}
      aria-hidden="true"
    >
      <span className="h-px flex-1 max-w-[180px] bg-gradient-to-r from-transparent via-[var(--sq-border-strong)] to-[var(--sq-accent-border)]" />
      <svg viewBox="0 0 56 26" fill="none" className="h-5 w-11 text-[var(--sq-accent)]">
        <circle cx="28" cy="13" r="6" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="28" cy="13" r="2.2" fill="var(--sq-accent-2)" />
        <circle cx="8" cy="13" r="1.5" fill="currentColor" opacity="0.65" />
        <circle cx="48" cy="13" r="1.5" fill="var(--sq-accent-2)" opacity="0.65" />
      </svg>
      <span className="h-px flex-1 max-w-[180px] bg-gradient-to-l from-transparent via-[var(--sq-border-strong)] to-[var(--sq-accent-border)]" />
    </div>
  );
}

/**
 * Subtle orbital corner filigree for dark monolith panels.
 */
export function IndianRangoliCorner({
  position = 'bottom-right',
  className = '',
}: {
  position?: 'top-right' | 'bottom-right';
  className?: string;
}) {
  const posClass =
    position === 'top-right' ? '-top-12 -right-12' : '-bottom-12 -right-12';
  return (
    <svg
      viewBox="0 0 180 180"
      fill="none"
      className={`pointer-events-none absolute ${posClass} h-44 w-44 opacity-25 select-none ${className}`}
      aria-hidden="true"
    >
      <circle cx="90" cy="90" r="76" stroke="var(--sq-decor-saffron)" strokeWidth="0.9" strokeDasharray="3 6" />
      <circle cx="90" cy="90" r="50" stroke="var(--sq-decor-green)" strokeWidth="0.8" />
      <circle cx="90" cy="90" r="24" stroke="var(--sq-decor-saffron)" strokeWidth="0.7" opacity="0.7" />
    </svg>
  );
}

export function CtaCornerMandala() {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const smooth = useSpring(scrollYProgress, BG_SPRING);
  const orbitY = useTransform(smooth, [0, 1], [-10, 12]);

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2.5rem] select-none"
      aria-hidden="true"
    >
      <div className="sq-cinema-grid absolute inset-0 opacity-75" />
      <div className="sq-lavender-aura -top-28 left-1/2 -translate-x-1/2 h-[320px] w-[540px]" />
      <div className="sq-emerald-aura -bottom-28 -right-16 h-[260px] w-[320px]" />
      <motion.svg
        style={reducedMotion ? undefined : { y: orbitY }}
        viewBox="0 0 640 320"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-40 will-change-transform"
      >
        <ellipse
          cx="320"
          cy="160"
          rx="290"
          ry="132"
          stroke="var(--sq-decor-saffron)"
          strokeWidth="0.9"
          strokeDasharray="4 8"
        />
        <ellipse
          cx="320"
          cy="160"
          rx="210"
          ry="92"
          stroke="var(--sq-decor-green)"
          strokeWidth="0.75"
          opacity="0.75"
        />
        <circle cx="610" cy="160" r="3" fill="var(--sq-decor-saffron)" opacity="0.75" />
        <circle cx="110" cy="160" r="2.8" fill="var(--sq-decor-green)" opacity="0.75" />
      </motion.svg>
    </div>
  );
}
