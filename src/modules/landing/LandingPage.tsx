import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Languages,
  Layers,
  MapPin,
  ReceiptText,
  SlidersHorizontal,
  Ticket,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ConnectedNodeTopology,
  StepGeometricHeader,
  type StepVisualKind,
} from '../../components/CinematicVisuals';
import {
  AnimatedCounter,
  ParallaxFrame,
  ScrollDepthLayer,
  ScrollReveal,
} from '../../components/ScrollReveal';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useLocationContext } from '../../contexts/LocationContext';
import type { TranslationKey } from '../../lib/i18n';
import { BHOPAL_LOCALITIES } from '../../lib/location';
import type { RankedBusinessItem } from '../../lib/ranking';
import { businessService, queueService, type CustomerTokenLiveView } from '../../services';
import { AuthCard, type AuthMode } from '../auth/AuthCard';
import { FeatureStoryShowcase } from './FeatureStoryShowcase';
import { HeroVisualComposition } from './HeroVisualComposition';
import {
  CtaCornerMandala,
  HeroIndianDecorations,
  IndianLotusDivider,
  IndianRangoliCorner,
  SectionOrbitalBackdrop,
} from './IndianDecorations';
import { LandingHeaderControls } from './LandingControls';
import { LiveShowcaseSection } from './LiveShowcaseSection';

const JOURNEY_STEPS: Array<{
  number: string;
  kind: StepVisualKind;
  badgeKey: TranslationKey;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  icon: LucideIcon;
}> = [
  {
    number: '01',
    kind: 'discover',
    badgeKey: 'landing.how.step1Badge',
    titleKey: 'landing.how.s1Title',
    descKey: 'landing.how.s1Desc',
    icon: MapPin,
  },
  {
    number: '02',
    kind: 'book',
    badgeKey: 'landing.how.step2Badge',
    titleKey: 'landing.how.s2Title',
    descKey: 'landing.how.s2Desc',
    icon: Ticket,
  },
  {
    number: '03',
    kind: 'track',
    badgeKey: 'landing.how.step3Badge',
    titleKey: 'landing.how.s3Title',
    descKey: 'landing.how.s3Desc',
    icon: Clock,
  },
  {
    number: '04',
    kind: 'complete',
    badgeKey: 'landing.how.step4Badge',
    titleKey: 'landing.how.s4Title',
    descKey: 'landing.how.s4Desc',
    icon: ReceiptText,
  },
];

const BUSINESS_BENEFITS: Array<{
  id: string;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  icon: LucideIcon;
}> = [
  {
    id: 'counters',
    titleKey: 'landing.business.b1Title',
    descKey: 'landing.business.b1Desc',
    icon: SlidersHorizontal,
  },
  {
    id: 'queues',
    titleKey: 'landing.business.b2Title',
    descKey: 'landing.business.b2Desc',
    icon: Layers,
  },
  {
    id: 'customers',
    titleKey: 'landing.business.b3Title',
    descKey: 'landing.business.b3Desc',
    icon: Users,
  },
  {
    id: 'catalog',
    titleKey: 'landing.business.b4Title',
    descKey: 'landing.business.b4Desc',
    icon: Building2,
  },
  {
    id: 'activity',
    titleKey: 'landing.business.b5Title',
    descKey: 'landing.business.b5Desc',
    icon: Activity,
  },
];

type LegalDialogType = 'privacy' | 'terms' | null;

export function LandingPage() {
  const { isAuthenticated, role, user } = useAuth();
  const { language, toggleLanguage, t } = useLanguage();
  const { location } = useLocationContext();

  const heroAuthRef = useRef<HTMLDivElement | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [liveBusinesses, setLiveBusinesses] = useState<RankedBusinessItem[]>([]);
  const [liveBusinessCount, setLiveBusinessCount] = useState<number | null>(null);
  const [activeUserToken, setActiveUserToken] = useState<CustomerTokenLiveView | null>(null);
  const [legalDialog, setLegalDialog] = useState<LegalDialogType>(null);

  useEffect(() => {
    let active = true;

    const loadPreviewBusinesses = async () => {
      const result = await businessService.searchBusinesses({
        userCoords: location.coords,
        localityName: location.source === 'locality' ? location.label : null,
        radiusKm: null,
        page: 1,
        pageSize: 4,
      });

      if (!active) return;
      if (result.connected && !result.error && result.data) {
        if (result.data.items?.length) {
          setLiveBusinesses(result.data.items);
        }
        if (typeof result.data.totalCount === 'number' && result.data.totalCount > 0) {
          setLiveBusinessCount(result.data.totalCount);
        }
      }
    };

    void loadPreviewBusinesses();
    return () => {
      active = false;
    };
  }, [location.coords, location.label, location.source]);

  // Fetch genuine active token only when signed in as a customer
  useEffect(() => {
    let active = true;

    if (!isAuthenticated || role !== 'customer' || !user?.id) {
      setActiveUserToken(null);
      return;
    }

    const loadActiveUserToken = async () => {
      const res = await queueService.getCustomerLiveTokens(user.id);
      if (!active) return;
      if (res.connected && !res.error && res.data?.length) {
        const live = res.data.find((entry) =>
          ['waiting', 'called', 'serving', 'recalled'].includes(entry.token.status)
        );
        setActiveUserToken(live ?? null);
      } else {
        setActiveUserToken(null);
      }
    };

    void loadActiveUserToken();
    return () => {
      active = false;
    };
  }, [isAuthenticated, role, user?.id]);

  const workspacePath =
    role === 'staff'
      ? '/staff'
      : role === 'admin'
        ? '/admin/businesses'
        : role === 'business_owner'
          ? '/business/queue'
          : '/tokens';

  const scrollToHeroAuth = (targetMode: AuthMode) => {
    setAuthMode(targetMode);
    heroAuthRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="min-h-dvh flex flex-col text-[var(--sq-text-strong)]">
      {/* Top Navigation Bar — Translucent Obsidian Glass 3-Zone Contract */}
      <header className="sq-nav-bar sticky top-0 z-30 h-16 backdrop-blur-xl border-b">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-[var(--sq-nav-text)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] rounded-full"
          >
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[image:var(--sq-btn-gold-bg)] text-sm font-extrabold text-[var(--sq-btn-gold-text)]"
              aria-hidden="true"
            >
              Q
            </span>
            <span>SmartQ 2.0</span>
          </Link>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav
            className="hidden lg:flex items-center gap-7 text-sm font-medium text-[var(--sq-nav-muted)]"
            aria-label={t('landing.nav.aria')}
          >
            <a
              href="#features"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('landing.nav.features')}
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('landing.nav.howItWorks')}
            </a>
            <a
              href="#for-businesses"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('landing.nav.forBusinesses')}
            </a>
            <a
              href="#showcase"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('landing.nav.showcase')}
            </a>
            <Link
              to="/explore"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('landing.nav.explore')}
            </Link>
          </nav>

          {/* Zone 3: Language + Theme Controls + 1 Primary Luminous CTA */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <LandingHeaderControls variant="navbar" />

            {isAuthenticated ? (
              <Link
                to={workspacePath}
                className="sq-btn-gold hidden sm:inline-flex min-h-[40px] items-center justify-center rounded-full px-5 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
              >
                {t('landing.nav.openWorkspace')}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => scrollToHeroAuth('demo')}
                className="sq-btn-gold hidden sm:inline-flex min-h-[40px] items-center justify-center rounded-full px-5 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('landing.nav.exploreDemo')}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* FIRST SCREEN — CINEMATIC DARK LAVENDER HERO + 3D DIGITAL TOKEN STAGE */}
        <section className="relative overflow-hidden border-b border-[var(--sq-border-subtle)]">
          <HeroIndianDecorations />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-24 space-y-14">
            <div className="w-full grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-10 items-center">
              {/* LEFT SIDE — OVERSIZED EXPRESSIVE TYPOGRAPHY, CTAs & INTEGRATED AUTH */}
              <div ref={heroAuthRef} className="lg:col-span-7 space-y-7">
                <div className="space-y-5">
                  <p className="text-xs sm:text-sm font-medium tracking-wide text-[var(--sq-accent)]">
                    {t('landing.hero.eyebrow')}
                  </p>
                  <h1 className="text-[clamp(2.75rem,5.2vw,4.5rem)] font-extrabold tracking-tight leading-[1.02] [text-wrap:balance]">
                    <span className="sq-headline-accent">{t('landing.hero.headline')}</span>
                  </h1>
                  <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed max-w-xl">
                    {t('landing.hero.description')}
                  </p>

                  {/* Primary Action Row */}
                  <div className="flex flex-wrap items-center gap-3.5 pt-1">
                    <Link
                      to="/explore"
                      className="sq-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 py-3 text-sm font-bold whitespace-nowrap shrink-0"
                    >
                      <span>{t('landing.hero.ctaExplore')}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    {!isAuthenticated ? (
                      <button
                        type="button"
                        onClick={() => scrollToHeroAuth('demo')}
                        className="sq-btn-secondary inline-flex min-h-[48px] items-center justify-center rounded-full px-6 py-3 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {t('landing.hero.ctaDemo')}
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Integrated Auth Surface */}
                <AuthCard mode={authMode} onModeChange={setAuthMode} compact />
              </div>

              {/* RIGHT SIDE — 3D GLASSMORPHISM DIGITAL TOKEN STACK & INTERACTIVE APP */}
              <div className="lg:col-span-5 flex justify-center lg:justify-end">
                <HeroVisualComposition
                  liveBusinesses={liveBusinesses}
                  liveBusinessCount={liveBusinessCount}
                  activeUserToken={activeUserToken}
                />
              </div>
            </div>

            {/* FULL-WIDTH FLOATING OBSIDIAN METRICS STRIP */}
            <ScrollReveal variant="fade-up" delayMs={60}>
              <dl className="sq-obsidian-panel grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--sq-border-subtle)] rounded-[2rem] overflow-hidden">
                <div className="px-6 py-5 sm:py-6">
                  <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                    {liveBusinessCount !== null
                      ? t('landing.stats.businessesLabel')
                      : t('landing.stats.localitiesLabel')}
                  </dt>
                  <dd className="mt-2 text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
                    <AnimatedCounter
                      value={liveBusinessCount ?? BHOPAL_LOCALITIES.length}
                      suffix={liveBusinessCount !== null ? '+' : ''}
                    />
                  </dd>
                </div>

                <div className="px-6 py-5 sm:py-6">
                  <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                    {t('landing.stats.workflowsLabel')}
                  </dt>
                  <dd className="mt-2 text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                    <AnimatedCounter value={15} />
                  </dd>
                </div>

                <div className="px-6 py-5 sm:py-6">
                  <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                    {t('landing.stats.languagesLabel')}
                  </dt>
                  <dd className="mt-2 text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--sq-accent-2)]">
                    <AnimatedCounter value={2} />
                  </dd>
                </div>

                <div className="px-6 py-5 sm:py-6">
                  <dt className="text-xs font-medium text-[var(--sq-text-muted)]">
                    {t('landing.stats.themesLabel')}
                  </dt>
                  <dd className="mt-2 text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                    <AnimatedCounter value={3} />
                  </dd>
                </div>
              </dl>
            </ScrollReveal>
          </div>
        </section>

        {/* SECTION A — TYPOGRAPHIC & ARCHITECTURAL SERVICE MATRIX (LAVENDER BACKLIT OBSIDIAN STAGE) */}
        <section className="sq-theme-section-alt relative overflow-hidden py-24 sm:py-32 border-b">
          <SectionOrbitalBackdrop align="center" />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
            <ScrollReveal variant="fade-up">
              <div className="max-w-3xl mx-auto text-center space-y-4">
                <p className="text-xs font-semibold tracking-wide text-[var(--sq-accent)]">
                  {t('landing.intro.eyebrow')}
                </p>
                <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-[1.06] [text-wrap:balance]">
                  {t('landing.intro.title')}
                </h2>
                <p className="text-base sm:text-lg text-[var(--sq-text-muted)] leading-relaxed">
                  {t('landing.intro.description')}
                </p>
              </div>
            </ScrollReveal>

            {/* Floating Rounded Obsidian Monolith with Typographic Bento & Connected Queue Flow */}
            <ScrollReveal variant="stage" delayMs={60}>
              <div className="relative">
                <div className="sq-lavender-aura -top-14 left-1/2 -translate-x-1/2 h-60 w-[86%]" />
                <div className="sq-emerald-aura -bottom-12 left-10 h-44 w-64" />

                <div className="sq-obsidian-panel relative z-10 rounded-[2.5rem] p-5 sm:p-8 space-y-7 overflow-hidden">
                  <div className="sq-cinema-grid absolute inset-0 opacity-45" aria-hidden="true" />

                  {/* Asymmetric 4-Tile Expressive Typography + Connected Geometry Bento */}
                  <div className="relative z-10 grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
                    {/* Tile 01: Hospitals & Family Care */}
                    <ScrollDepthLayer
                      layer="illustration"
                      intensity={0.55}
                      enableScale={false}
                      className="lg:col-span-7 flex"
                    >
                      <Link
                        to="/explore?category=healthcare"
                        className="group sq-depth-hover relative w-full overflow-hidden rounded-[1.75rem] border border-[var(--sq-accent-border)] bg-[var(--sq-surface-soft)] p-6 sm:p-7 flex flex-col justify-between gap-6"
                      >
                        <div className="sq-ribbon-flow absolute inset-x-0 top-0 h-[2px]" aria-hidden="true" />
                        <div className="flex items-start justify-between gap-4">
                          <span className="sq-display-numeral text-6xl sm:text-7xl">01</span>
                          <svg viewBox="0 0 112 56" fill="none" className="h-12 w-24 shrink-0" aria-hidden="true">
                            <circle cx="88" cy="28" r="20" stroke="var(--sq-accent)" strokeWidth="0.9" strokeDasharray="3 5" opacity="0.7" />
                            <path d="M8 40 C 32 10, 56 44, 88 28" stroke="var(--sq-accent-2)" strokeWidth="1.6" strokeLinecap="round" />
                            <circle cx="8" cy="40" r="3" fill="var(--sq-accent)" />
                            <circle cx="88" cy="28" r="4" fill="var(--sq-accent-2)" />
                          </svg>
                        </div>

                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-[var(--sq-accent)]">
                            {language === 'hi'
                              ? 'अस्पताल और परिवार देखभाल · भोपाल'
                              : 'Hospitals & Family Care · Bhopal'}
                          </p>
                          <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-snug">
                            {language === 'hi'
                              ? 'परिवार और बुजुर्गों के लिए शांत, व्यवस्थित अस्पताल अनुभव'
                              : 'Calm, dignified clinic visits for families and senior citizens'}
                          </h3>
                          <span className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-[var(--sq-accent-2)] group-hover:translate-x-1 transition-transform">
                            <span>{t('explore.allHealthcare')}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </div>
                      </Link>
                    </ScrollDepthLayer>

                    {/* Right Stack: Tile 02 + Paired Tiles 03 & 04 */}
                    <ScrollDepthLayer
                      layer="foreground"
                      intensity={0.5}
                      enableScale={false}
                      className="lg:col-span-5"
                    >
                      <div className="grid grid-cols-1 gap-4 h-full">
                        <Link
                          to={role === 'customer' ? '/tokens' : isAuthenticated ? workspacePath : '/explore'}
                          className="group sq-depth-hover relative overflow-hidden rounded-[1.75rem] border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-5 sm:p-6 flex flex-col justify-between gap-4"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="sq-display-numeral text-5xl">02</span>
                            <span className="font-mono text-[11px] font-semibold text-[var(--sq-accent-2)]">
                              Live ETA Sync
                            </span>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold text-[var(--sq-accent-2)]">
                              {language === 'hi'
                                ? 'घर से डिजिटल टोकन · लाइव प्रतीक्षा'
                                : 'Home Queue Tracking · Live ETA'}
                            </p>
                            <p className="text-base font-bold text-[var(--sq-text-strong)] leading-snug mt-1">
                              {language === 'hi'
                                ? 'बिना कतार में खड़े हुए अपनी बारी का समय जानें'
                                : 'Track your live token comfortably from home'}
                            </p>
                          </div>
                        </Link>

                        <div className="grid grid-cols-2 gap-4">
                          <Link
                            to="/explore?category=healthcare"
                            className="group sq-depth-hover relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-4 sm:p-5 flex flex-col justify-between gap-3"
                          >
                            <span className="sq-display-numeral text-3xl sm:text-4xl">03</span>
                            <div>
                              <p className="text-xs sm:text-sm font-bold text-[var(--sq-text-strong)] leading-tight">
                                {language === 'hi' ? 'फार्मेसी पिकअप' : 'Pharmacy Pickup'}
                              </p>
                              <p className="text-[11px] text-[var(--sq-text-muted)] mt-1">
                                Digital Bills
                              </p>
                            </div>
                          </Link>

                          <Link
                            to="/explore?category=personal_care"
                            className="group sq-depth-hover relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-4 sm:p-5 flex flex-col justify-between gap-3"
                          >
                            <span className="sq-display-numeral text-3xl sm:text-4xl">04</span>
                            <div>
                              <p className="text-xs sm:text-sm font-bold text-[var(--sq-text-strong)] leading-tight">
                                {language === 'hi' ? 'सैलून व सेवाएँ' : 'Salons & Studios'}
                              </p>
                              <p className="text-[11px] text-[var(--sq-text-muted)] mt-1">
                                Counter Queues
                              </p>
                            </div>
                          </Link>
                        </div>
                      </div>
                    </ScrollDepthLayer>
                  </div>

                  {/* Three Core Pillar Statements (Clean Hairline Divided Row, Zero Nested Boxes) */}
                  <div className="relative z-10 grid grid-cols-1 gap-6 md:grid-cols-3 pt-6 border-t border-[var(--sq-border-subtle)]">
                    <div className="space-y-2.5 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[var(--sq-accent)]">
                          01 · {t('landing.intro.card1Eyebrow')}
                        </p>
                        <h3 className="text-lg font-bold text-[var(--sq-text-strong)] leading-snug">
                          {t('landing.intro.card1Title')}
                        </h3>
                        <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                          {t('landing.intro.card1Desc')}
                        </p>
                      </div>
                      <Link
                        to="/explore"
                        className="inline-flex items-center gap-1.5 pt-2 text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap self-start"
                      >
                        <span>{t('landing.footer.exploreServices')}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>

                    <div className="space-y-2.5 flex flex-col justify-between md:border-l md:border-[var(--sq-border-subtle)] md:pl-6">
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[var(--sq-accent-2)]">
                          02 · {t('landing.intro.card2Eyebrow')}
                        </p>
                        <h3 className="text-lg font-bold text-[var(--sq-text-strong)] leading-snug">
                          {t('landing.intro.card2Title')}
                        </h3>
                        <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                          {t('landing.intro.card2Desc')}
                        </p>
                      </div>
                      {isAuthenticated ? (
                        <Link
                          to={workspacePath}
                          className="inline-flex items-center gap-1.5 pt-2 text-xs font-semibold text-[var(--sq-accent-2)] hover:underline whitespace-nowrap self-start"
                        >
                          <span>{t('landing.nav.openWorkspace')}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => scrollToHeroAuth('demo')}
                          className="inline-flex items-center gap-1.5 pt-2 text-xs font-semibold text-[var(--sq-accent-2)] hover:underline whitespace-nowrap self-start cursor-pointer"
                        >
                          <span>{t('landing.nav.exploreDemo')}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5 flex flex-col justify-between md:border-l md:border-[var(--sq-border-subtle)] md:pl-6">
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[var(--sq-accent)]">
                          03 · {t('landing.intro.card3Eyebrow')}
                        </p>
                        <h3 className="text-lg font-bold text-[var(--sq-text-strong)] leading-snug">
                          {t('landing.intro.card3Title')}
                        </h3>
                        <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                          {t('landing.intro.card3Desc')}
                        </p>
                      </div>
                      <Link
                        to="/explore?view=map"
                        className="inline-flex items-center gap-1.5 pt-2 text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap self-start"
                      >
                        <span>{t('home.liveMapCta')}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </ScrollReveal>

            <IndianLotusDivider className="pt-2" />
          </div>
        </section>

        {/* SECTION B — 14 MODULAR FEATURE CAPABILITIES */}
        <FeatureStoryShowcase
          onLaunchDemo={() => scrollToHeroAuth('demo')}
          liveBusinesses={liveBusinesses}
        />

        {/* SECTION C — HOW SMARTQ WORKS (PROGRESSIVE 4-STEP TYPOGRAPHIC JOURNEY) */}
        <section
          id="how-it-works"
          className="sq-theme-section-alt relative overflow-hidden py-24 sm:py-32 border-b"
        >
          <SectionOrbitalBackdrop align="left" className="opacity-65" />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <ScrollReveal variant="fade-up">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl space-y-3.5">
                  <p className="text-xs font-semibold tracking-wide text-[var(--sq-accent)]">
                    {t('landing.how.eyebrow')}
                  </p>
                  <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-[1.08] [text-wrap:balance]">
                    {t('landing.how.title')}
                  </h2>
                  <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                    {t('landing.how.description')}
                  </p>
                </div>

                {/* Luminous Lavender-to-Emerald Orbital Curve Accent */}
                <div className="hidden md:block w-56 pb-2" aria-hidden="true">
                  <svg viewBox="0 0 240 34" className="w-full h-8">
                    <defs>
                      <linearGradient id="sqSectionRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="var(--sq-accent)" />
                        <stop offset="100%" stopColor="var(--sq-accent-2)" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M12 22 C44 22, 56 8, 82 8 C108 8, 120 20, 152 20 L228 20"
                      fill="none"
                      stroke="url(#sqSectionRibbon)"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
            </ScrollReveal>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {JOURNEY_STEPS.map((step, idx) => {
                const StepIcon = step.icon;
                return (
                  <ScrollReveal key={step.number} variant="step" delayMs={idx * 90}>
                    <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[1.75rem] p-4 sm:p-5 flex flex-col gap-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[var(--sq-accent)]">
                          {t(step.badgeKey)}
                        </span>
                        <StepIcon
                          className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0"
                          aria-hidden="true"
                        />
                      </div>

                      <StepGeometricHeader number={step.number} kind={step.kind} />

                      <div className="space-y-1.5 flex-1">
                        <h3 className="text-base font-bold text-[var(--sq-text-strong)] leading-snug">
                          {t(step.titleKey)}
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] leading-relaxed">
                          {t(step.descKey)}
                        </p>
                      </div>
                    </article>
                  </ScrollReveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION D — FOR BUSINESSES & STAFF */}
        <section
          id="for-businesses"
          className="relative overflow-hidden py-24 sm:py-32 border-b border-[var(--sq-border-subtle)]"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 items-start">
              <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
                <ScrollReveal variant="fade-up">
                  <div className="space-y-4">
                    <p className="text-xs font-semibold tracking-wide text-[var(--sq-accent)]">
                      {t('landing.business.eyebrow')}
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-[1.08] [text-wrap:balance]">
                      {t('landing.business.title')}
                    </h2>
                    <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                      {t('landing.business.description')}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {!isAuthenticated ? (
                        <>
                          <button
                            type="button"
                            onClick={() => scrollToHeroAuth('signup')}
                            className="sq-btn-primary inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{t('landing.business.registerCta')}</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => scrollToHeroAuth('demo')}
                            className="sq-btn-secondary inline-flex min-h-[46px] items-center justify-center rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {t('landing.business.ownerDemoCta')}
                          </button>
                        </>
                      ) : role === 'business_owner' ? (
                        <Link
                          to="/business/queue"
                          className="sq-btn-primary inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0"
                        >
                          <span>{t('landing.nav.openWorkspace')}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </ScrollReveal>

                <ScrollReveal variant="stage" delayMs={100}>
                  <ScrollDepthLayer layer="illustration" intensity={0.65} enableScale={false}>
                    <ConnectedNodeTopology variant="counters" />
                  </ScrollDepthLayer>
                </ScrollReveal>
              </div>

              <div className="lg:col-span-7 sq-obsidian-panel divide-y divide-[var(--sq-border-subtle)] rounded-[2.25rem] overflow-hidden">
                {BUSINESS_BENEFITS.map((benefit, idx) => {
                  const Icon = benefit.icon;
                  const badgeTone =
                    idx % 2 === 0
                      ? 'bg-[var(--sq-accent-soft)] text-[var(--sq-accent)] border border-[var(--sq-accent-border)]'
                      : 'bg-[var(--sq-accent-2-soft)] text-[var(--sq-accent-2)] border border-[var(--sq-accent-2-border)]';
                  return (
                    <ScrollReveal key={benefit.id} variant="fade-up" delayMs={idx * 65}>
                      <div className="p-6 sm:p-7 flex items-start gap-4 hover:bg-[var(--sq-surface-hover)] transition-colors">
                        <span
                          className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${badgeTone}`}
                          aria-hidden="true"
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="space-y-1.5 min-w-0">
                          <h3 className="text-base font-bold text-[var(--sq-text-strong)]">
                            0{idx + 1}. {t(benefit.titleKey)}
                          </h3>
                          <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                            {t(benefit.descKey)}
                          </p>
                        </div>
                      </div>
                    </ScrollReveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION E — LIVE PRODUCT SHOWCASE */}
        <LiveShowcaseSection onLaunchDemo={() => scrollToHeroAuth('demo')} />

        {/* SECTION F — OUR VISION (BHOPAL SPATIAL ORBITAL NETWORK WITH PARALLAX) */}
        <section className="sq-theme-section-alt relative overflow-hidden py-24 sm:py-32 border-y">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
              <ScrollReveal variant="stage" className="lg:col-span-5">
                <ParallaxFrame strength={10}>
                  <div className="relative">
                    <div className="sq-lavender-aura -inset-4 opacity-35" />
                    <div className="relative z-10">
                      <ConnectedNodeTopology
                        variant="bhopal"
                        liveBusinessCount={liveBusinessCount}
                      />
                    </div>
                  </div>
                </ParallaxFrame>
              </ScrollReveal>

              <ScrollReveal variant="fade-up" delayMs={90} className="lg:col-span-7 space-y-5">
                <p className="text-xs font-semibold tracking-wide text-[var(--sq-accent)]">
                  {t('landing.vision.eyebrow')}
                </p>
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-[1.08] [text-wrap:balance]">
                  {t('landing.vision.title')}
                </h2>
                <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                  {t('landing.vision.p1')}
                </p>
                <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                  {t('landing.vision.p2')}
                </p>

                <div className="pt-2 space-y-3 text-sm text-[var(--sq-text)]">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2
                      className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{t('landing.vision.point1')}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2
                      className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{t('landing.vision.point2')}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2
                      className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{t('landing.vision.point3')}</span>
                  </div>
                </div>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* SECTION G — FINAL CINEMATIC CTA MONOLITH WITH EMERGING LAVENDER BLOOM */}
        <section className="relative overflow-hidden py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <ScrollReveal variant="stage">
              <div className="relative">
                <div className="sq-lavender-aura -top-16 left-1/2 -translate-x-1/2 h-64 w-[80%]" />
                <div className="sq-emerald-aura -bottom-16 right-12 h-52 w-72" />

                <div className="sq-hero-emerald sq-grain relative z-10 overflow-hidden rounded-[2.75rem] border px-6 py-16 sm:px-14 sm:py-20 text-center">
                  <CtaCornerMandala />
                  <IndianRangoliCorner position="bottom-right" className="opacity-20 z-[1]" />

                  <div className="relative z-10 space-y-6">
                    <h2 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight text-[var(--sq-cta-text)] max-w-3xl mx-auto leading-[1.06] [text-wrap:balance]">
                      {t('landing.cta.title')}
                    </h2>
                    <p className="text-sm sm:text-base text-[var(--sq-cta-muted)] max-w-xl mx-auto leading-relaxed">
                      {t('landing.cta.description')}
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-3.5 pt-3">
                      {isAuthenticated ? (
                        <Link
                          to={workspacePath}
                          className="sq-btn-gold inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full px-8 py-3 text-sm font-bold hover:scale-[1.02] transition-transform whitespace-nowrap shrink-0"
                        >
                          <span>{t('landing.nav.openWorkspace')}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => scrollToHeroAuth('signup')}
                          className="sq-btn-gold inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full px-8 py-3 text-sm font-bold hover:scale-[1.02] transition-transform whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>{t('landing.cta.getStarted')}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}

                      {!isAuthenticated ? (
                        <button
                          type="button"
                          onClick={() => scrollToHeroAuth('demo')}
                          className="inline-flex min-h-[50px] items-center justify-center rounded-full border border-white/20 bg-white/8 backdrop-blur-sm px-8 py-3 text-sm font-semibold text-[var(--sq-cta-text)] hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {t('landing.nav.exploreDemo')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      {/* SECTION H — QUIET REFINED FOOTER */}
      <footer className="sq-theme-section-alt border-t">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-10">
          <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {/* Brand Column */}
            <div className="space-y-4">
              <Link
                to="/"
                className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-[var(--sq-text-strong)]"
              >
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[image:var(--sq-btn-gradient)] text-sm font-extrabold text-[var(--sq-btn-text)]"
                  aria-hidden="true"
                >
                  Q
                </span>
                <span>SmartQ 2.0</span>
              </Link>
              <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] leading-relaxed">
                {t('landing.footer.tagline')}
              </p>
              <button
                type="button"
                onClick={toggleLanguage}
                className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Languages className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>{language === 'en' ? 'English / हिंदी' : 'हिंदी / English'}</span>
              </button>
            </div>

            {/* Discovery & Customer Navigation (role-scoped) */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[var(--sq-text-strong)]">
                {t('landing.footer.colCustomer')}
              </p>
              <ul className="space-y-2 text-sm text-[var(--sq-text-muted)]">
                <li>
                  <Link
                    to="/explore"
                    className="hover:text-[var(--sq-accent)] transition-colors"
                  >
                    {t('landing.footer.exploreServices')}
                  </Link>
                </li>
                {role === 'customer' ? (
                  <>
                    <li>
                      <Link
                        to="/tokens"
                        className="hover:text-[var(--sq-accent)] transition-colors"
                      >
                        {t('landing.footer.myTokens')}
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/orders"
                        className="hover:text-[var(--sq-accent)] transition-colors"
                      >
                        {t('landing.footer.myOrdersBills')}
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/history"
                        className="hover:text-[var(--sq-accent)] transition-colors"
                      >
                        {t('landing.footer.visitHistory')}
                      </Link>
                    </li>
                  </>
                ) : null}
              </ul>
            </div>

            {/* Role-Scoped Workspace Navigation */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[var(--sq-text-strong)]">
                {t('landing.footer.colWorkspaces')}
              </p>
              <ul className="space-y-2 text-sm text-[var(--sq-text-muted)]">
                {!isAuthenticated ? (
                  <li>
                    <Link
                      to="/auth"
                      className="hover:text-[var(--sq-accent)] transition-colors"
                    >
                      {t('landing.footer.signInDemo')}
                    </Link>
                  </li>
                ) : role === 'customer' ? (
                  <li>
                    <Link
                      to="/tokens"
                      className="hover:text-[var(--sq-accent)] transition-colors"
                    >
                      {t('landing.footer.myTokens')}
                    </Link>
                  </li>
                ) : role === 'business_owner' ? (
                  <li>
                    <Link
                      to="/business/queue"
                      className="hover:text-[var(--sq-accent)] transition-colors"
                    >
                      {t('landing.footer.businessPortal')}
                    </Link>
                  </li>
                ) : role === 'staff' ? (
                  <li>
                    <Link
                      to="/staff"
                      className="hover:text-[var(--sq-accent)] transition-colors"
                    >
                      {t('landing.footer.staffWorkspace')}
                    </Link>
                  </li>
                ) : role === 'admin' ? (
                  <li>
                    <Link
                      to="/admin/businesses"
                      className="hover:text-[var(--sq-accent)] transition-colors"
                    >
                      {t('landing.footer.adminGovernance')}
                    </Link>
                  </li>
                ) : null}
              </ul>
            </div>

            {/* Platform & Legal */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[var(--sq-text-strong)]">
                {t('landing.footer.colPlatform')}
              </p>
              <ul className="space-y-2 text-sm text-[var(--sq-text-muted)]">
                <li>
                  <Link
                    to="/health"
                    className="hover:text-[var(--sq-accent)] transition-colors"
                  >
                    {t('landing.footer.systemHealth')}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/account"
                    className="hover:text-[var(--sq-accent)] transition-colors"
                  >
                    {t('landing.footer.accountSettings')}
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalDialog('privacy')}
                    className="hover:text-[var(--sq-accent)] transition-colors text-left cursor-pointer"
                  >
                    {t('landing.footer.privacyNotice')}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalDialog('terms')}
                    className="hover:text-[var(--sq-accent)] transition-colors text-left cursor-pointer"
                  >
                    {t('landing.footer.termsOfUse')}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-[var(--sq-border-subtle)] flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--sq-text-subtle)]">
            <p>{t('landing.footer.copyright', { year: new Date().getFullYear() })}</p>
            <p>{t('landing.footer.supportNote')}</p>
          </div>
        </div>
      </footer>

      {/* Lightweight Legal Notice Modal (Privacy / Terms) */}
      {legalDialog ? (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          onClick={() => setLegalDialog(null)}
        >
          <div
            className="sq-obsidian-panel w-full max-w-lg rounded-3xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h3
                id="legal-modal-title"
                className="text-lg font-bold text-[var(--sq-text-strong)]"
              >
                {legalDialog === 'privacy'
                  ? t('landing.legal.privacyTitle')
                  : t('landing.legal.termsTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setLegalDialog(null)}
                aria-label={t('landing.legal.closeAria')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--sq-text-subtle)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {legalDialog === 'privacy' ? (
              <div className="space-y-2.5 text-sm text-[var(--sq-text-muted)] leading-relaxed">
                <p>{t('landing.legal.privacyP1')}</p>
                <p>{t('landing.legal.privacyP2')}</p>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm text-[var(--sq-text-muted)] leading-relaxed">
                <p>{t('landing.legal.termsP1')}</p>
                <p>{t('landing.legal.termsP2')}</p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalDialog(null)}
                className="sq-btn-primary inline-flex min-h-[40px] items-center justify-center rounded-full px-5 py-2 text-xs font-bold cursor-pointer"
              >
                {t('landing.legal.close')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
