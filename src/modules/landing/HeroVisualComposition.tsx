import { Clock, MapPin, ShieldCheck, Smartphone, Sparkles, Ticket, Users } from 'lucide-react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { DigitalTokenCard3D } from '../../components/CinematicVisuals';
import { useLanguage } from '../../contexts/LanguageContext';
import { getLocalizedTokenStatusLabel } from '../../lib/i18n';
import { BHOPAL_LOCALITIES } from '../../lib/location';
import type { RankedBusinessItem } from '../../lib/ranking';
import type { CustomerTokenLiveView } from '../../services';
import { ShowcaseIndianDecorations } from './IndianDecorations';
import { SmartphoneShowcase } from './SmartphoneShowcase';

export interface HeroVisualCompositionProps {
  liveBusinesses?: RankedBusinessItem[];
  liveBusinessCount?: number | null;
  activeUserToken?: CustomerTokenLiveView | null;
}

const HERO_SPRING = {
  stiffness: 115,
  damping: 26,
  mass: 0.36,
};

export function HeroVisualComposition({
  liveBusinesses = [],
  liveBusinessCount = null,
  activeUserToken = null,
}: HeroVisualCompositionProps) {
  const { language, t } = useLanguage();
  const [viewMode, setViewMode] = useState<'story' | 'app'>('story');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsCompact(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end start'],
  });

  const smooth = useSpring(scrollYProgress, HERO_SPRING);
  const factor = reducedMotion ? 0 : isCompact ? 0.38 : 1;

  // Layer 2: Primary 3D Digital Token Pass glides upward at medium speed
  const cardY = useTransform(smooth, [0, 1], [0, -18 * factor]);
  // Layer 3: Secondary floating glass cards glide independently
  const leftCardY = useTransform(smooth, [0, 1], [0, -26 * factor]);
  const rightCardY = useTransform(smooth, [0, 1], [0, -34 * factor]);
  const stripY = useTransform(smooth, [0, 1], [0, -22 * factor]);

  const leadBusiness = liveBusinesses[0] ?? null;
  const secondBusiness = liveBusinesses[1] ?? null;
  const hasRealUserToken = Boolean(activeUserToken?.token);

  return (
    <div ref={stageRef} className="relative flex flex-col items-center w-full">
      {/* Functional Mode Switcher — 3D Token Pass vs Interactive App */}
      <div
        className="relative z-20 mb-5 inline-flex items-center gap-1 rounded-full p-1 sq-theme-segment border border-[var(--sq-border)]"
        role="tablist"
        aria-label={t('landing.showcase.tabsAria')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'story'}
          onClick={() => setViewMode('story')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'story'
              ? 'sq-theme-segment-active'
              : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
          <span>{t('landing.hero.viewStory')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'app'}
          onClick={() => setViewMode('app')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'app'
              ? 'sq-theme-segment-active'
              : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5 text-[var(--sq-accent-2)]" aria-hidden="true" />
          <span>{t('landing.hero.viewApp')}</span>
        </button>
      </div>

      {viewMode === 'app' ? (
        <SmartphoneShowcase liveBusinesses={liveBusinesses} />
      ) : (
        <div className="relative w-full max-w-[385px] sm:max-w-[430px] pt-1 pb-2 space-y-3.5">
          {/* Layer 1: Ambient Glows & Animated Orbital Rings */}
          <ShowcaseIndianDecorations />

          {/* Layer 2: Primary 3D Glassmorphism Digital Token Card */}
          <motion.div
            style={reducedMotion ? undefined : { y: cardY }}
            className="relative z-10 will-change-transform"
          >
            <DigitalTokenCard3D
              liveToken={activeUserToken}
              liveBusiness={leadBusiness}
              mode="hero"
            />
          </motion.div>

          {/* Layer 3: Paired Floating Glass Depth Cards (Genuine SmartQ Data Only) */}
          <div className="relative z-20 grid grid-cols-2 gap-2.5">
            <motion.div
              style={reducedMotion ? undefined : { y: leftCardY }}
              className="sq-cinema-glass sq-depth-hover rounded-2xl px-3.5 py-3 flex items-center gap-2.5 min-w-0 will-change-transform"
            >
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#a78bfa]/20 border border-[#c4b5fd]/30 text-[#ddd6fe] shrink-0"
                aria-hidden="true"
              >
                {hasRealUserToken ? (
                  <Ticket className="h-4 w-4" />
                ) : (
                  <MapPin className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-white/65 truncate">
                  {hasRealUserToken
                    ? t('tokens.labelStatus')
                    : liveBusinessCount !== null
                      ? t('landing.stats.businessesLabel')
                      : t('landing.stats.localitiesLabel')}
                </p>
                <p className="text-base font-extrabold font-mono tabular-nums text-white leading-tight truncate">
                  {hasRealUserToken && activeUserToken
                    ? getLocalizedTokenStatusLabel(language, activeUserToken.token.status)
                    : liveBusinessCount !== null
                      ? `${liveBusinessCount}+`
                      : `${BHOPAL_LOCALITIES.length}`}
                </p>
                <p className="text-[10px] font-medium text-[#6ee7b7] truncate">
                  {hasRealUserToken && activeUserToken
                    ? `${activeUserToken.positionAhead} ${t('landing.phone.ahead')}`
                    : 'Bhopal · Live Index'}
                </p>
              </div>
            </motion.div>

            <motion.div
              style={reducedMotion ? undefined : { y: rightCardY }}
              className="sq-cinema-glass sq-depth-hover rounded-2xl px-3.5 py-3 flex items-center gap-2.5 min-w-0 will-change-transform"
            >
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#34d399]/18 border border-[#34d399]/30 text-[#6ee7b7] shrink-0"
                aria-hidden="true"
              >
                {hasRealUserToken ? (
                  <Clock className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-white/65 truncate">
                  {hasRealUserToken ? t('tokens.labelEta') : t('landing.phone.seniorTitle')}
                </p>
                <p className="text-base font-extrabold font-mono tabular-nums text-white leading-tight truncate">
                  {hasRealUserToken && activeUserToken
                    ? activeUserToken.estimatedWaitMinutes !== null
                      ? `~${activeUserToken.estimatedWaitMinutes} min`
                      : t('tokens.etaUnavailable')
                    : '2:1 Fair'}
                </p>
                <p className="text-[10px] text-white/65 truncate">
                  {hasRealUserToken
                    ? t('tokens.realtimeSynced')
                    : 'Priority Queue Engine'}
                </p>
              </div>
            </motion.div>
          </div>

          {/* Layer 3: Compact Connected Network Strip (Real Data / Second Listing) */}
          <motion.div
            style={reducedMotion ? undefined : { y: stripY }}
            className="relative z-20 sq-cinema-glass rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 will-change-transform"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Users className="h-4 w-4 text-[#c4b5fd] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-white/65 truncate">
                  {hasRealUserToken
                    ? t('tokens.labelNowServing')
                    : secondBusiness
                      ? 'Nearby in Bhopal'
                      : 'SmartQ Queue Network'}
                </p>
                <p className="text-xs font-semibold text-white truncate tabular-nums">
                  {hasRealUserToken && activeUserToken
                    ? activeUserToken.nowServingToken
                      ? `${activeUserToken.nowServingToken} → ${activeUserToken.token.display_token}`
                      : activeUserToken.token.display_token
                    : secondBusiness
                      ? `${secondBusiness.name}${secondBusiness.locality ? ` · ${secondBusiness.locality}` : ''}`
                      : `${BHOPAL_LOCALITIES.length} mapped Bhopal localities`}
                </p>
              </div>
            </div>
            <span className="font-mono tabular-nums text-[11px] font-bold text-[#6ee7b7] whitespace-nowrap shrink-0">
              {hasRealUserToken
                ? 'Active'
                : secondBusiness?.supports_smartq_booking
                  ? 'Bookable'
                  : 'QR Ready'}
            </span>
          </motion.div>
        </div>
      )}
    </div>
  );
}
