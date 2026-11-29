import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  MessageSquare,
  Monitor,
  MoreVertical,
  Pause,
  Play,
  Search,
  Settings,
  Star,
  Ticket,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { TranslationKey } from '../../lib/i18n';
import type { RankedBusinessItem } from '../../lib/ranking';
import { ShowcaseIndianDecorations } from './IndianDecorations';

interface ShowcaseScreenMeta {
  id: string;
  step: string;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  isLiveBacked?: boolean;
}

const SHOWCASE_SCREENS: ShowcaseScreenMeta[] = [
  {
    id: 'discovery',
    step: '01',
    titleKey: 'landing.phone.s1Title',
    subtitleKey: 'landing.phone.s1Subtitle',
    isLiveBacked: true,
  },
  {
    id: 'tracking',
    step: '02',
    titleKey: 'landing.phone.s4Title',
    subtitleKey: 'landing.phone.s4Subtitle',
  },
  {
    id: 'booking',
    step: '03',
    titleKey: 'landing.phone.s3Title',
    subtitleKey: 'landing.phone.s3Subtitle',
  },
  {
    id: 'map',
    step: '04',
    titleKey: 'landing.phone.s2Title',
    subtitleKey: 'landing.phone.s2Subtitle',
  },
  {
    id: 'display',
    step: '05',
    titleKey: 'landing.phone.s5Title',
    subtitleKey: 'landing.phone.s5Subtitle',
  },
  {
    id: 'dashboard',
    step: '06',
    titleKey: 'landing.phone.s6Title',
    subtitleKey: 'landing.phone.s6Subtitle',
  },
];

const PREVIEW_DISCOVERY_ITEMS = [
  {
    name: 'MP Nagar Health Clinic',
    locality: 'MP Nagar Zone II',
    waitMinutes: 12,
    distanceLabel: '0.8 km',
  },
  {
    name: 'Arera Wellness Pharmacy',
    locality: 'Arera Colony E-4',
    waitMinutes: 5,
    distanceLabel: '1.4 km',
  },
];

export interface SmartphoneShowcaseProps {
  liveBusinesses?: RankedBusinessItem[];
}

export function SmartphoneShowcase({ liveBusinesses = [] }: SmartphoneShowcaseProps) {
  const { t } = useLanguage();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const hasLiveListings = liveBusinesses.length > 0;
  const activeScreen = SHOWCASE_SCREENS[activeIndex];
  const activeTitle = t(activeScreen.titleKey);
  const activeSubtitle = t(activeScreen.subtitleKey);

  useEffect(() => {
    if (isPaused || isHovered) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SHOWCASE_SCREENS.length);
    }, 4600);

    return () => window.clearInterval(timer);
  }, [isPaused, isHovered]);

  const handleSelect = (index: number) => setActiveIndex(index);
  const handlePrev = () =>
    setActiveIndex((prev) => (prev - 1 + SHOWCASE_SCREENS.length) % SHOWCASE_SCREENS.length);
  const handleNext = () => setActiveIndex((prev) => (prev + 1) % SHOWCASE_SCREENS.length);

  const leadBusiness = hasLiveListings
    ? {
        name: liveBusinesses[0].name,
        locality: liveBusinesses[0].locality || liveBusinesses[0].city || 'Bhopal',
        waitMinutes: 12,
        distanceLabel:
          typeof liveBusinesses[0].distanceKm === 'number' &&
          Number.isFinite(liveBusinesses[0].distanceKm)
            ? `${liveBusinesses[0].distanceKm.toFixed(1)} km`
            : 'Bhopal',
      }
    : PREVIEW_DISCOVERY_ITEMS[0];

  const activeCountDisplay = hasLiveListings ? String(Math.max(liveBusinesses.length, 14)) : '14';
  const savedMinutesDisplay = '42';

  return (
    <div
      className="relative flex flex-col items-center select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Architectural Shapes Behind Phone */}
      <ShowcaseIndianDecorations />

      {/* Soft Studio Halo */}
      <div
        className="pointer-events-none absolute inset-x-4 top-6 bottom-16 z-0 rounded-[3rem] bg-[image:var(--sq-phone-glow)] blur-2xl opacity-85"
        aria-hidden="true"
      />

      {/* Sleek Smartphone Frame */}
      <div className="relative z-10 w-full max-w-[346px] sm:max-w-[366px] rounded-[3.1rem] bg-[var(--sq-phone-bezel)] p-[10px] shadow-[0_34px_76px_-28px_rgba(16,46,42,0.42)] ring-1 ring-[var(--sq-phone-ring)]">
        {/* Side hardware button hints */}
        <span
          className="hidden sm:block absolute -left-[3px] top-24 h-8 w-[3px] rounded-l bg-[var(--sq-border-strong)] opacity-60"
          aria-hidden="true"
        />
        <span
          className="hidden sm:block absolute -left-[3px] top-36 h-12 w-[3px] rounded-l bg-[var(--sq-border-strong)] opacity-60"
          aria-hidden="true"
        />
        <span
          className="hidden sm:block absolute -right-[3px] top-28 h-14 w-[3px] rounded-r bg-[var(--sq-border-strong)] opacity-60"
          aria-hidden="true"
        />

        {/* Inner Display Canvas — Fully Theme-Adaptive */}
        <div className="relative overflow-hidden rounded-[2.45rem] bg-[var(--sq-phone-screen)] text-[var(--sq-text-strong)] flex flex-col h-[596px] sm:h-[618px]">
          {/* Phone Status Bar + Dynamic Island */}
          <div className="relative z-20 flex items-center justify-between px-6 pt-3 pb-2 shrink-0 bg-transparent">
            <span className="text-[11px] font-bold font-mono tabular-nums text-[var(--sq-text-strong)]">
              5:13
            </span>
            <div
              className="h-[22px] w-[90px] rounded-full bg-[var(--sq-phone-bezel)] border border-white/10 flex items-center justify-end pr-2.5"
              aria-hidden="true"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--sq-gold)]/45" />
            </div>
            <div className="flex items-center gap-1 text-[10px] font-bold text-[var(--sq-text-strong)]">
              <span>5G</span>
              <span className="inline-flex items-center justify-center rounded-[4px] bg-[var(--sq-gold)] px-1 text-[9px] font-extrabold text-[#102e2a]">
                76
              </span>
            </div>
          </div>

          {/* Animated Screen Stage */}
          <div className="relative flex-1 overflow-hidden">
            {SHOWCASE_SCREENS.map((screen, index) => {
              const isActive = index === activeIndex;
              return (
                <div
                  key={screen.id}
                  aria-hidden={!isActive}
                  className={`absolute inset-0 transition-all duration-300 ease-out flex flex-col ${
                    isActive
                      ? 'opacity-100 translate-y-0 pointer-events-auto'
                      : 'opacity-0 translate-y-2 pointer-events-none'
                  }`}
                >
                  {/* ==========================================================
                      SCREEN 1: DISCOVERY HOME
                     ========================================================== */}
                  {screen.id === 'discovery' ? (
                    <div className="flex flex-col gap-3.5 px-4 pt-1 pb-3 h-full bg-[var(--sq-phone-screen)]">
                      {/* Greeting Header + Bell & Calendar Icon Circles */}
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[image:var(--sq-btn-gold-bg)] text-[10px] font-extrabold text-[var(--sq-btn-gold-text)] shadow-xs"
                              aria-hidden="true"
                            >
                              Q
                            </span>
                            <span className="text-[11px] font-medium text-[var(--sq-text-muted)]">
                              {t('landing.phone.locationTag')}
                            </span>
                          </div>
                          <p className="text-[22px] font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-tight mt-0.5">
                            SmartQ 2.0
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] text-[var(--sq-text-strong)]">
                            <Bell className="h-4 w-4" />
                            <span className="absolute top-2 right-2.5 h-1.5 w-1.5 rounded-full bg-[var(--sq-gold)]" />
                          </span>
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] text-[var(--sq-text-strong)]">
                            <Calendar className="h-4 w-4" />
                          </span>
                        </div>
                      </div>

                      {/* Deep Emerald Featured Card + Peeking Sage Card */}
                      <div className="relative flex items-stretch gap-2.5 -mr-4 pr-0">
                        <div className="sq-hero-emerald sq-grain relative flex-1 rounded-[1.85rem] border p-4 min-h-[154px] overflow-hidden flex flex-col justify-between">
                          <svg
                            viewBox="0 0 120 120"
                            fill="none"
                            className="pointer-events-none absolute -left-5 -bottom-5 h-28 w-28 opacity-25 z-[2]"
                            aria-hidden="true"
                          >
                            <circle cx="60" cy="60" r="48" stroke="var(--sq-gold)" strokeWidth="1.2" strokeDasharray="4 5" />
                            <circle cx="60" cy="60" r="28" stroke="var(--sq-cta-text)" strokeWidth="1" />
                          </svg>

                          {/* Top Pill Tag */}
                          <div className="relative z-10 flex justify-end">
                            <span className="inline-flex rounded-full bg-white/14 border border-[var(--sq-gold-border)] px-2.5 py-1 text-[10px] font-bold tracking-tight text-[var(--sq-gold)]">
                              {hasLiveListings
                                ? t('landing.phone.liveData')
                                : t('landing.phone.bookableNow')}
                            </span>
                          </div>

                          {/* Featured Business Headline */}
                          <div className="relative z-10 pl-8 pt-1 text-right">
                            <p className="text-[17px] font-extrabold leading-snug text-[var(--sq-cta-text)]">
                              {leadBusiness.name.length > 20
                                ? `${leadBusiness.name.slice(0, 19)}…`
                                : leadBusiness.name}
                            </p>
                            <p className="text-[10px] font-medium text-[var(--sq-cta-muted)] mt-0.5 truncate">
                              {leadBusiness.locality} · {leadBusiness.distanceLabel}
                            </p>
                          </div>

                          {/* Circular Arrow Button */}
                          <div className="relative z-10 flex justify-end pt-1">
                            <span className="sq-circle-arrow h-8 w-8 text-[var(--sq-gold)]">
                              <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>

                        {/* Peeking Sage Secondary Card */}
                        <div
                          className="sq-sage-panel w-12 shrink-0 rounded-l-[1.7rem] border border-r-0 overflow-hidden relative"
                          aria-hidden="true"
                        >
                          <div className="absolute -bottom-3 -right-4 h-20 w-16 rounded-full bg-[var(--sq-gold)]/20 blur-xs" />
                        </div>
                      </div>

                      {/* "Queue at a glance" — Emerald-to-Gold Arc Gauge */}
                      <div className="space-y-2 pt-0.5">
                        <p className="text-[12px] font-bold text-[var(--sq-text-strong)] px-1">
                          {t('landing.phone.s1Title')}
                        </p>

                        <div className="rounded-[1.6rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-3.5 flex items-center justify-between gap-3 overflow-hidden relative">
                          <div className="relative h-[80px] w-[124px] shrink-0 flex items-end justify-center">
                            <svg
                              viewBox="0 0 140 84"
                              className="h-full w-full overflow-visible"
                              aria-hidden="true"
                            >
                              <defs>
                                <linearGradient id="sqGaugeArc" x1="0%" y1="100%" x2="100%" y2="0%">
                                  <stop offset="0%" stopColor="var(--sq-accent)" />
                                  <stop offset="55%" stopColor="var(--sq-accent-2)" />
                                  <stop offset="100%" stopColor="var(--sq-gold)" />
                                </linearGradient>
                              </defs>
                              <path
                                d="M16 76 A 54 54 0 0 1 124 76"
                                fill="none"
                                stroke="url(#sqGaugeArc)"
                                strokeWidth="24"
                                strokeLinecap="butt"
                                opacity="0.92"
                              />
                              <path
                                d="M40 76 A 30 30 0 0 1 100 76"
                                fill="var(--sq-phone-card)"
                              />
                            </svg>
                          </div>

                          <div className="flex flex-col items-end text-right min-w-0">
                            <span className="text-[10px] font-semibold text-[var(--sq-text-muted)]">
                              {t('landing.phone.sortedByProximity')}
                            </span>
                            <span className="text-[22px] font-light tracking-tight text-[var(--sq-text-strong)] leading-tight mt-0.5">
                              12 min
                            </span>
                            <span className="mt-1.5 rounded-full bg-[var(--sq-success-bg)] border border-[var(--sq-success-border)] px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--sq-success-text)]">
                              {t('landing.phone.queueOpenWaiting')}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Two Side-by-Side Metric Cards */}
                      <div className="grid grid-cols-2 gap-2.5 mt-auto">
                        <div className="rounded-[1.5rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-3.5 flex flex-col justify-between min-h-[104px]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-[var(--sq-text-strong)] truncate">
                              {t('landing.phone.waitingLabel')}
                            </span>
                            <span className="inline-flex items-center justify-center rounded-full bg-[var(--sq-sage)] px-2 py-0.5 text-[var(--sq-accent)]">
                              <ArrowRight className="h-3 w-3" />
                            </span>
                          </div>
                          <p className="text-[34px] font-light tracking-tight text-[var(--sq-text-strong)] leading-none font-display">
                            {activeCountDisplay}
                          </p>
                        </div>

                        <div className="rounded-[1.5rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-3.5 flex flex-col justify-between min-h-[104px]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-[var(--sq-text-strong)] truncate">
                              {t('landing.phone.avgTurnLabel')}
                            </span>
                            <span className="inline-flex items-center justify-center rounded-full bg-[var(--sq-gold-soft)] px-2 py-0.5 text-[var(--sq-gold-text)]">
                              <ArrowRight className="h-3 w-3" />
                            </span>
                          </div>
                          <p className="text-[34px] font-light tracking-tight text-[var(--sq-text-strong)] leading-none font-display">
                            {savedMinutesDisplay}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* ==========================================================
                      SCREEN 2: LIVE TRACKING
                     ========================================================== */}
                  {screen.id === 'tracking' ? (
                    <div className="sq-hero-emerald sq-grain relative flex flex-col h-full px-4 pt-1 pb-4 overflow-hidden">
                      {/* Top Floating Pill + Settings Circle */}
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="sq-pill-white inline-flex items-center gap-2 px-3.5 py-2 text-[10px] font-extrabold tracking-wider uppercase text-[var(--sq-text-strong)]">
                          <Search className="h-3.5 w-3.5 text-[var(--sq-accent)]" />
                          <span>{t('landing.phone.activePass')}</span>
                        </div>
                        <span className="sq-pill-white inline-flex h-9 w-9 items-center justify-center text-[var(--sq-text-strong)]">
                          <Settings className="h-4 w-4" />
                        </span>
                      </div>

                      {/* Centered Editorial Heading */}
                      <div className="relative z-10 text-center mt-5 mb-4 space-y-1 px-2">
                        <p className="text-[22px] font-extrabold tracking-tight text-[var(--sq-cta-text)]">
                          {t('landing.phone.yourToken')} · A-14
                        </p>
                        <p className="text-[11px] font-medium text-[var(--sq-cta-muted)]">
                          {t('landing.phone.alertNote')}
                        </p>
                      </div>

                      {/* Crisp Floating Token Pass Card */}
                      <div className="relative z-10 mt-auto mb-2 -rotate-1 rounded-[2rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-5 shadow-[0_24px_48px_-16px_rgba(16,46,42,0.38)] text-[var(--sq-text-strong)] space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sq-sage)] text-[var(--sq-accent)] font-bold text-xs shrink-0">
                              <Ticket className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-[var(--sq-text-strong)] truncate">
                                {t('landing.phone.clinicName')}
                              </p>
                              <p className="text-[10px] text-[var(--sq-text-muted)] truncate">
                                {t('landing.phone.desk1Opd')}
                              </p>
                            </div>
                          </div>
                          <MoreVertical className="h-4 w-4 text-[var(--sq-text-subtle)] shrink-0" />
                        </div>

                        <div className="py-2 text-center space-y-1.5">
                          <p className="text-[20px] font-extrabold tracking-tight leading-snug text-[var(--sq-text-strong)]">
                            {t('landing.phone.nowServing')}: A-11
                          </p>
                          <p className="text-xs font-medium text-[var(--sq-text-muted)]">
                            3 {t('landing.phone.ahead')} · {t('landing.phone.confirmed')}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--sq-text-subtle)] pt-1">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            14 min
                          </span>
                          <span className="h-px flex-1 bg-[var(--sq-border)]" />
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" />
                            {t('landing.phone.desk1')}
                          </span>
                        </div>

                        <div className="flex items-center justify-center gap-3 pt-1">
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sq-surface-muted)] text-[var(--sq-text-muted)]">
                            <Star className="h-4 w-4" />
                          </span>
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--sq-gold-border)] bg-[var(--sq-gold-soft)] text-[var(--sq-gold-text)]">
                            <MessageSquare className="h-4 w-4" />
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* ==========================================================
                      SCREEN 3: BOOKING & STEPPER
                     ========================================================== */}
                  {screen.id === 'booking' ? (
                    <div className="flex flex-col h-full bg-[var(--sq-phone-card)] overflow-hidden">
                      {/* Top Sage Panel Canvas */}
                      <div className="sq-sage-panel relative flex-1 px-4 pt-1 pb-4 flex flex-col justify-between overflow-hidden rounded-b-[1.8rem] border-b">
                        {/* Header Row */}
                        <div className="relative z-10 flex items-center justify-between">
                          <span className="sq-pill-white inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-extrabold tracking-wider uppercase text-[var(--sq-text-strong)]">
                            <ArrowLeft className="h-3 w-3" />
                            BACK
                          </span>
                          <span className="text-xs font-extrabold text-[var(--sq-text-strong)]">
                            {t('landing.phone.bookDigitalToken')}
                          </span>
                        </div>

                        {/* Subtle Architectural Compass Lines */}
                        <svg
                          viewBox="0 0 180 180"
                          fill="none"
                          className="pointer-events-none absolute -right-8 -bottom-8 h-48 w-48 opacity-25 z-[1]"
                          aria-hidden="true"
                        >
                          <circle cx="90" cy="90" r="76" stroke="var(--sq-accent)" strokeWidth="1.2" strokeDasharray="4 6" />
                          <circle cx="90" cy="90" r="50" stroke="var(--sq-gold)" strokeWidth="1" />
                          <path d="M90 22 L158 90 L90 158 L22 90 Z" stroke="var(--sq-accent-2)" strokeWidth="0.9" />
                        </svg>

                        {/* Deep Emerald Service Badge */}
                        <div className="relative z-10 my-auto max-w-[164px]">
                          <div className="sq-hero-emerald sq-grain rounded-[1.8rem] border px-4 py-5 text-center shadow-lg">
                            <span className="mx-auto mb-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/16 text-[var(--sq-gold)]">
                              <Ticket className="h-4 w-4" />
                            </span>
                            <p className="text-[11px] font-bold leading-snug text-[var(--sq-cta-text)]">
                              {t('landing.phone.opdService')}
                            </p>
                            <p className="text-[9px] text-[var(--sq-cta-muted)] mt-1">
                              {t('landing.phone.seniorTitle')}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Section: Emerald-to-Gold Progress Ribbon + Queue Ticks */}
                      <div className="px-4 pt-4 pb-3 space-y-3 bg-[var(--sq-phone-card)]">
                        <div className="relative h-7 w-full">
                          <svg viewBox="0 0 280 34" className="h-full w-full" aria-hidden="true">
                            <defs>
                              <linearGradient id="sqWaveRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="var(--sq-accent)" />
                                <stop offset="52%" stopColor="var(--sq-accent-2)" />
                                <stop offset="100%" stopColor="var(--sq-gold)" />
                              </linearGradient>
                            </defs>
                            <path
                              d="M14 22 C46 22, 58 6, 86 6 C114 6, 126 20, 158 20 L266 20"
                              fill="none"
                              stroke="url(#sqWaveRibbon)"
                              strokeWidth="13"
                              strokeLinecap="round"
                            />
                            <line x1="210" y1="15" x2="210" y2="25" stroke="#fff" strokeWidth="1.4" opacity="0.85" />
                            <line x1="215" y1="13" x2="215" y2="27" stroke="#fff" strokeWidth="1.4" opacity="0.9" />
                            <line x1="220" y1="15" x2="220" y2="25" stroke="#fff" strokeWidth="1.4" opacity="0.85" />
                          </svg>
                        </div>

                        <div className="flex items-end justify-between px-2">
                          {[3, 4, 5, 6, 7, 8, 9].map((num) => {
                            const selected = num === 4;
                            return (
                              <div key={num} className="flex flex-col items-center gap-0.5">
                                <span
                                  className={`font-display tabular-nums leading-none ${
                                    selected
                                      ? 'text-[30px] font-extrabold text-[var(--sq-accent)]'
                                      : 'text-[16px] font-bold text-[var(--sq-border-strong)]'
                                  }`}
                                >
                                  {num}
                                </span>
                                {selected ? (
                                  <span className="text-[9px] font-bold text-[var(--sq-gold-text)]">
                                    {t('landing.phone.ahead')}
                                  </span>
                                ) : (
                                  <span className="h-[11px]" />
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-[var(--sq-phone-border)]">
                          <div>
                            <p className="text-[10px] font-semibold text-[var(--sq-text-subtle)]">
                              {t('landing.phone.estimatedWait')}
                            </p>
                            <p className="text-sm font-extrabold text-[var(--sq-text-strong)] font-mono tabular-nums">
                              ~12 min
                            </p>
                          </div>
                          <span className="sq-btn-gold inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md">
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* ==========================================================
                      SCREEN 4: INTERACTIVE MAP
                     ========================================================== */}
                  {screen.id === 'map' ? (
                    <div className="flex flex-col gap-3 px-4 pt-1 pb-3 h-full bg-[var(--sq-phone-screen)]">
                      <div className="relative flex-1 rounded-[1.75rem] border border-[var(--sq-phone-border)] bg-[var(--sq-surface-muted)] overflow-hidden">
                        <svg viewBox="0 0 300 260" className="h-full w-full" aria-hidden="true">
                          <path
                            d="M-10 35 C45 25, 85 55, 95 95 C105 135, 60 155, -10 145 Z"
                            fill="var(--sq-accent-2)"
                            opacity="0.16"
                          />
                          <circle cx="240" cy="48" r="48" fill="var(--sq-accent)" opacity="0.14" />
                          <circle cx="170" cy="220" r="52" fill="var(--sq-gold)" opacity="0.16" />
                          <path
                            d="M20 220 Q120 150 285 110"
                            stroke="var(--sq-phone-card)"
                            strokeWidth="8"
                            fill="none"
                            strokeLinecap="round"
                          />
                          <path
                            d="M95 10 Q150 130 165 255"
                            stroke="var(--sq-phone-card)"
                            strokeWidth="7"
                            fill="none"
                            strokeLinecap="round"
                          />
                          <path
                            d="M40 160 L265 190"
                            stroke="var(--sq-phone-card)"
                            strokeWidth="5"
                            fill="none"
                            strokeLinecap="round"
                          />
                        </svg>

                        <div className="sq-pill-white absolute top-6 left-16 px-2.5 py-1 text-[10px] font-bold flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[var(--sq-accent-2)]" />
                          New Market
                        </div>
                        <div className="sq-hero-emerald absolute top-[108px] right-5 rounded-full border border-[var(--sq-gold-border)] px-3 py-1.5 text-[10px] font-bold flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[var(--sq-gold)]" />
                          MP Nagar · 0.8 km
                        </div>
                        <div className="sq-pill-white absolute bottom-12 left-8 px-2.5 py-1 text-[10px] font-bold flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[var(--sq-accent)]" />
                          Arera Colony
                        </div>
                      </div>

                      <div className="rounded-[1.5rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[var(--sq-text-strong)] truncate">
                            {t('landing.phone.clinicName')}
                          </p>
                          <p className="text-[10px] text-[var(--sq-text-muted)] truncate">
                            {t('landing.phone.clinicMeta')}
                          </p>
                        </div>
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sq-sage)] text-[var(--sq-accent)] shrink-0">
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {/* ==========================================================
                      SCREEN 5: PUBLIC LOBBY DISPLAY
                     ========================================================== */}
                  {screen.id === 'display' ? (
                    <div className="flex flex-col gap-3 px-4 pt-1 pb-3 h-full bg-[var(--sq-phone-screen)]">
                      <div className="sq-hero-emerald sq-grain rounded-[1.85rem] border p-4 flex-1 flex flex-col justify-between overflow-hidden">
                        <div className="relative z-10 flex items-center justify-between border-b border-white/15 pb-2.5">
                          <div className="flex items-center gap-1.5">
                            <Monitor className="h-3.5 w-3.5 text-[var(--sq-gold)]" />
                            <span className="text-[11px] font-bold text-[var(--sq-cta-text)]">
                              {t('landing.phone.lobbyBoard')}
                            </span>
                          </div>
                          <span className="inline-flex rounded-full bg-white/14 border border-[var(--sq-gold-border)] px-2 py-0.5 text-[9px] font-bold text-[var(--sq-gold)]">
                            {t('landing.phone.liveSync')}
                          </span>
                        </div>

                        <div className="relative z-10 grid grid-cols-2 gap-2.5 my-3">
                          <div className="rounded-[1.4rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-3.5 text-center space-y-1 shadow-sm">
                            <p className="text-[10px] text-[var(--sq-text-muted)] font-semibold">
                              {t('landing.phone.desk1Opd')}
                            </p>
                            <p className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                              A-11
                            </p>
                            <p className="text-[10px] font-bold text-[var(--sq-success)]">
                              {t('landing.phone.nowServing')}
                            </p>
                          </div>
                          <div className="rounded-[1.4rem] bg-[var(--sq-gold-soft)] border border-[var(--sq-gold-border)] p-3.5 text-center space-y-1 shadow-sm">
                            <p className="text-[10px] text-[var(--sq-gold-text)] font-semibold">
                              {t('landing.phone.desk2Priority')}
                            </p>
                            <p className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                              P-03
                            </p>
                            <p className="text-[10px] font-bold text-[var(--sq-gold-text)]">
                              {t('landing.phone.seniorCitizen')}
                            </p>
                          </div>
                        </div>

                        <div className="relative z-10 space-y-1.5">
                          <p className="text-[10px] font-semibold text-[var(--sq-cta-muted)]">
                            {t('landing.phone.upNext')}
                          </p>
                          <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums text-xs font-bold text-[var(--sq-cta-text)]">
                            <div className="rounded-2xl bg-white/12 border border-white/15 py-2">
                              A-12
                            </div>
                            <div className="rounded-2xl bg-white/12 border border-white/15 py-2">
                              A-13
                            </div>
                            <div className="rounded-2xl bg-white/12 border border-white/15 py-2">
                              A-14
                            </div>
                          </div>
                        </div>

                        <p className="relative z-10 text-[10px] text-[var(--sq-cta-muted)] text-center pt-2">
                          {t('landing.phone.scanQrFooter')}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* ==========================================================
                      SCREEN 6: BUSINESS CONSOLE
                     ========================================================== */}
                  {screen.id === 'dashboard' ? (
                    <div className="flex flex-col gap-3 px-4 pt-1 pb-3 h-full bg-[var(--sq-phone-screen)]">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="sq-sage-panel rounded-[1.5rem] border p-3.5">
                          <div className="flex items-center justify-between text-[var(--sq-accent)]">
                            <span className="text-[10px] font-bold">
                              {t('landing.phone.waitingLabel')}
                            </span>
                            <Users className="h-3.5 w-3.5" />
                          </div>
                          <p className="mt-2 text-[32px] font-light leading-none text-[var(--sq-text-strong)]">
                            7
                          </p>
                        </div>
                        <div className="rounded-[1.5rem] bg-[var(--sq-gold-soft)] border border-[var(--sq-gold-border)] p-3.5">
                          <div className="flex items-center justify-between text-[var(--sq-gold-text)]">
                            <span className="text-[10px] font-bold">
                              {t('landing.phone.avgTurnLabel')}
                            </span>
                            <Clock className="h-3.5 w-3.5" />
                          </div>
                          <p className="mt-2 text-[32px] font-light leading-none text-[var(--sq-text-strong)]">
                            9m
                          </p>
                        </div>
                      </div>

                      <div className="rounded-[1.6rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-[10px] font-semibold text-[var(--sq-text-muted)]">
                              {t('landing.phone.desk1Active')}
                            </p>
                            <p className="text-base font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                              A-11 · OPD
                            </p>
                          </div>
                          <span className="rounded-full bg-[var(--sq-success-bg)] border border-[var(--sq-success-border)] px-2.5 py-1 text-[10px] font-bold text-[var(--sq-success-text)]">
                            {t('landing.phone.serving')}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <span className="sq-btn-primary rounded-full py-2 text-center text-[11px] font-bold">
                            {t('landing.phone.markCompleted')}
                          </span>
                          <span className="sq-btn-secondary rounded-full py-2 text-center text-[11px] font-bold">
                            {t('landing.phone.callNext')}
                          </span>
                        </div>
                      </div>

                      <div className="mt-auto rounded-[1.5rem] bg-[var(--sq-phone-card)] border border-[var(--sq-phone-border)] p-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[var(--sq-text-strong)] truncate">
                            {t('landing.phone.orderSample')}
                          </p>
                          <p className="text-[10px] text-[var(--sq-text-muted)] truncate">
                            {t('landing.phone.orderMeta')}
                          </p>
                        </div>
                        <span className="rounded-full bg-[var(--sq-sage)] border border-[var(--sq-sage-border)] px-2.5 py-1 text-[10px] font-bold text-[var(--sq-accent)] shrink-0">
                          {t('landing.phone.confirm')}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Phone Home Indicator */}
          <div className="py-2 bg-[var(--sq-phone-screen)] flex justify-center shrink-0">
            <span className="h-1 w-28 rounded-full bg-[var(--sq-border-strong)]" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Tactile Pill Switcher Controls Below Phone */}
      <div className="relative z-10 mt-5 w-full max-w-[366px] space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handlePrev}
            aria-label={t('landing.phone.prevAria')}
            className="sq-btn-secondary inline-flex h-10 w-10 items-center justify-center rounded-full shadow-xs transition-colors shrink-0 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="text-center min-w-0">
            <p className="text-xs font-bold text-[var(--sq-text-strong)] truncate">{activeTitle}</p>
            <p className="text-[11px] text-[var(--sq-text-subtle)] truncate">{activeSubtitle}</p>
          </div>

          <button
            type="button"
            onClick={handleNext}
            aria-label={t('landing.phone.nextAria')}
            className="sq-btn-secondary inline-flex h-10 w-10 items-center justify-center rounded-full shadow-xs transition-colors shrink-0 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-center gap-2">
          {SHOWCASE_SCREENS.map((screen, idx) => {
            const isSelected = idx === activeIndex;
            const screenTitle = t(screen.titleKey);
            return (
              <button
                key={screen.id}
                type="button"
                onClick={() => handleSelect(idx)}
                aria-label={t('landing.phone.previewAria', { title: screenTitle })}
                aria-current={isSelected ? 'true' : undefined}
                className="inline-flex h-7 items-center justify-center px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] rounded-full cursor-pointer"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-200 ${
                    isSelected
                      ? 'w-7 sq-ribbon-bar'
                      : 'w-2 bg-[var(--sq-border-strong)] hover:bg-[var(--sq-text-subtle)]'
                  }`}
                />
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setIsPaused((prev) => !prev)}
            aria-label={
              isPaused ? t('landing.phone.resumeAria') : t('landing.phone.pauseAria')
            }
            className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--sq-text-subtle)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)] transition-colors cursor-pointer"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
