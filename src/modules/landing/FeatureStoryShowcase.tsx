import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Headphones,
  HeartHandshake,
  Languages,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Ticket,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GeometricFeatureArt } from '../../components/CinematicVisuals';
import { ScrollDepthLayer, ScrollReveal } from '../../components/ScrollReveal';
import { useLanguage } from '../../contexts/LanguageContext';
import type { RankedBusinessItem } from '../../lib/ranking';
import { SectionOrbitalBackdrop } from './IndianDecorations';

type StoryCategory = 'all' | 'customer' | 'business' | 'access';

export interface FeatureStoryShowcaseProps {
  onLaunchDemo: () => void;
  liveBusinesses?: RankedBusinessItem[];
}

export function FeatureStoryShowcase({
  onLaunchDemo,
  liveBusinesses = [],
}: FeatureStoryShowcaseProps) {
  const { language, toggleLanguage, t } = useLanguage();
  const [filter, setFilter] = useState<StoryCategory>('all');

  const show = (cat: Exclude<StoryCategory, 'all'>) => filter === 'all' || filter === cat;

  return (
    <section
      id="features"
      className="relative overflow-hidden py-24 sm:py-32 border-b border-[var(--sq-border-subtle)]"
    >
      <SectionOrbitalBackdrop align="right" className="opacity-70" />

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        {/* Section Heading + Functional Interactive Filter Bar */}
        <ScrollReveal variant="fade-up">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-3.5">
              <p className="text-xs font-semibold tracking-wide text-[var(--sq-accent)]">
                {t('landing.stories.eyebrow')}
              </p>
              <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-[1.08] [text-wrap:balance]">
                {t('landing.stories.title')}
              </h2>
              <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                {t('landing.stories.description')}
              </p>
            </div>

            <div
              className="sq-theme-segment inline-flex flex-wrap items-center gap-1 rounded-full p-1.5 border border-[var(--sq-border)] self-start"
              role="tablist"
              aria-label={t('landing.stories.eyebrow')}
            >
              {(
                [
                  { id: 'all', label: t('landing.stories.filterAll') },
                  { id: 'customer', label: t('landing.stories.filterCustomer') },
                  { id: 'business', label: t('landing.stories.filterBusiness') },
                  { id: 'access', label: t('landing.stories.filterAccess') },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[40px] rounded-full px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'sq-theme-segment-active'
                        : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </ScrollReveal>

        {/* CHAPTER 1: CUSTOMER DISCOVERY & LIVE QUEUE ARCHITECTURE (Features 1–7) */}
        {show('customer') ? (
          <div className="space-y-6">
            <ScrollReveal variant="fade-up">
              <div className="flex items-center justify-between border-b border-[var(--sq-border-subtle)] pb-3.5">
                <h3 className="text-sm font-semibold text-[var(--sq-text-strong)]">
                  01. {t('landing.stories.chapter1Label')}
                </h3>
                <Link
                  to="/explore"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] whitespace-nowrap"
                >
                  <span>{t('landing.showcase.openDirectory')}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </ScrollReveal>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-12">
              {/* 1. Business Discovery — Dynamic Grid + Live Directory Nodes */}
              <ScrollReveal variant="fade-up" delayMs={0} className="lg:col-span-7">
                <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[2rem] p-5 sm:p-7 flex flex-col justify-between gap-5">
                  <GeometricFeatureArt variant="discovery" liveBusinesses={liveBusinesses} />
                  <div className="flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[var(--sq-accent)]">
                        {t('landing.stories.s1Tag')}
                      </p>
                      <h4 className="text-lg sm:text-xl font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s1Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s1Desc')}
                      </p>
                    </div>
                    <Link
                      to="/explore"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap self-start"
                    >
                      <span>{t('landing.footer.exploreServices')}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              </ScrollReveal>

              {/* 2. Nearby Services — Animated Orbital Radar */}
              <ScrollReveal variant="fade-up" delayMs={80} className="lg:col-span-5">
                <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[2rem] p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <GeometricFeatureArt variant="radar" />
                  <div className="flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[var(--sq-accent-2)]">
                        {t('landing.stories.s2Tag')}
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s2Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s2Desc')}
                      </p>
                    </div>
                    <Link
                      to="/explore?view=map"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap self-start"
                    >
                      <span>{t('home.liveMapCta')}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              </ScrollReveal>

              {/* 3. Digital Token Booking — Interactive 3D Glassmorphism Token Card */}
              <ScrollReveal variant="fade-up" delayMs={40} className="lg:col-span-5">
                <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[2rem] p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <GeometricFeatureArt variant="token-qr" liveBusinesses={liveBusinesses} />
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[var(--sq-accent)]">
                      {t('landing.stories.s3Tag')}
                    </p>
                    <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                      {t('landing.stories.s3Title')}
                    </h4>
                    <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                      {t('landing.stories.s3Desc')}
                    </p>
                  </div>
                </article>
              </ScrollReveal>

              {/* 4. Live Queue Tracking + 5. Intelligent ETA + 6. QR-Based Access */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* 4. Live Queue Tracking — Obsidian Luminous Pass */}
                <ScrollReveal variant="fade-up" delayMs={90}>
                  <article className="sq-hero-emerald sq-grain sq-depth-hover relative overflow-hidden h-full rounded-[2rem] border p-6 flex flex-col justify-between gap-5">
                    <div className="sq-lavender-aura -top-16 -right-12 h-40 w-40 opacity-35" />
                    <div className="relative z-10 space-y-1.5">
                      <p className="text-xs font-medium text-[var(--sq-gold)]">
                        {t('landing.stories.s4Tag')}
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-cta-text)]">
                        {t('landing.stories.s4Title')}
                      </h4>
                      <p className="text-xs sm:text-sm text-[var(--sq-cta-muted)] leading-relaxed">
                        {t('landing.stories.s4Desc')}
                      </p>
                    </div>

                    <ScrollDepthLayer layer="foreground" intensity={0.6} enableScale={false}>
                      <div className="relative z-10 rounded-2xl bg-[var(--sq-surface-soft)] border border-[var(--sq-border)] p-4 text-[var(--sq-text-strong)] space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Ticket className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                            <span className="font-mono tabular-nums text-lg font-extrabold">A-14</span>
                          </div>
                          <span className="text-xs font-semibold text-[var(--sq-success-text)] tabular-nums">
                            {t('landing.phone.nowServing')}: A-11
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--sq-surface-muted)] overflow-hidden">
                          <div className="h-full w-3/4 rounded-full sq-ribbon-bar" />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[var(--sq-text-muted)] tabular-nums">
                          <span>3 {t('landing.phone.ahead')}</span>
                          <span>{t('landing.phone.visualPreview')}</span>
                        </div>
                      </div>
                    </ScrollDepthLayer>
                  </article>
                </ScrollReveal>

                {/* 5. Intelligent ETA — Luminous Pace Dial */}
                <ScrollReveal variant="fade-up" delayMs={150}>
                  <article className="sq-obsidian-panel sq-depth-hover h-full rounded-[2rem] p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[var(--sq-accent-2)]">
                        {t('landing.stories.s5Tag')}
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s5Title')}
                      </h4>
                      <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s5Desc')}
                      </p>
                    </div>

                    <ScrollDepthLayer layer="foreground" intensity={0.75} enableScale={false}>
                      <div className="rounded-2xl bg-[var(--sq-surface-muted)] border border-[var(--sq-border-subtle)] p-4 flex items-center justify-between gap-3">
                        <svg viewBox="0 0 120 66" className="h-14 w-24 shrink-0" aria-hidden="true">
                          <defs>
                            <linearGradient id="sqStoryEtaArc" x1="0%" y1="100%" x2="100%" y2="0%">
                              <stop offset="0%" stopColor="var(--sq-accent)" />
                              <stop offset="100%" stopColor="var(--sq-accent-2)" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M12 58 A 48 48 0 0 1 108 58"
                            fill="none"
                            stroke="var(--sq-border)"
                            strokeWidth="11"
                            strokeLinecap="round"
                          />
                          <path
                            d="M12 58 A 48 48 0 0 1 92 22"
                            fill="none"
                            stroke="url(#sqStoryEtaArc)"
                            strokeWidth="11"
                            strokeLinecap="round"
                          />
                        </svg>
                        <div className="text-right">
                          <p className="text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                            ~14m
                          </p>
                          <p className="text-[11px] text-[var(--sq-text-muted)] inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-[var(--sq-accent)]" aria-hidden="true" />
                            <span>Counter-aware</span>
                          </p>
                        </div>
                      </div>
                    </ScrollDepthLayer>
                  </article>
                </ScrollReveal>

                {/* 6. QR-Based Access — Entrance QR + Counter Check-in Visual */}
                <ScrollReveal variant="fade-up" delayMs={180} className="sm:col-span-2">
                  <article className="sq-obsidian-panel sq-theme-card-interactive sq-depth-hover rounded-[2rem] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                    <div className="space-y-1.5 max-w-md">
                      <p className="text-xs font-medium text-[var(--sq-accent)]">
                        {t('landing.stories.s6Tag')}
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s6Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s6Desc')}
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[var(--sq-surface-muted)] border border-[var(--sq-border)] px-4 py-3.5 flex items-center gap-3.5 shrink-0">
                      <span
                        className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--sq-accent-soft)] border border-[var(--sq-accent-border)] text-[var(--sq-accent)] shrink-0"
                        aria-hidden="true"
                      >
                        <QrCode className="h-6 w-6" />
                      </span>
                      <div className="text-xs space-y-0.5">
                        <p className="font-semibold text-[var(--sq-text-strong)]">
                          {t('landing.phone.qrReady')}
                        </p>
                        <p className="font-mono tabular-nums text-[11px] text-[var(--sq-text-muted)]">
                          QR Check-In · Counter Verified
                        </p>
                      </div>
                    </div>
                  </article>
                </ScrollReveal>
              </div>

              {/* 7. Senior Citizen Priority — Sculptural 2:1 Ratio & Connected Dual-Lane Flow */}
              <ScrollReveal variant="stage" delayMs={60} className="lg:col-span-12">
                <div className="relative">
                  <div className="sq-lavender-aura -inset-x-6 -top-10 h-44 opacity-30" />
                  <article className="group sq-obsidian-panel relative z-10 rounded-[2.25rem] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-5 sm:p-8 lg:p-9">
                    <ScrollDepthLayer
                      layer="illustration"
                      intensity={0.75}
                      enableScale={false}
                      className="lg:col-span-5 flex justify-center"
                    >
                      <GeometricFeatureArt variant="priority-ratio" />
                    </ScrollDepthLayer>
                    <div className="lg:col-span-7 flex flex-col justify-center space-y-4">
                      <p className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--sq-accent)]">
                        <HeartHandshake className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
                        <span>{t('landing.stories.s7Tag')}</span>
                      </p>
                      <h4 className="text-2xl sm:text-3xl font-extrabold text-[var(--sq-text-strong)] tracking-tight [text-wrap:balance]">
                        {t('landing.stories.s7Title')}
                      </h4>
                      <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s7Desc')}
                      </p>
                      <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-[var(--sq-text)]">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 text-[var(--sq-success)]" aria-hidden="true" />
                          <span>{t('landing.phone.seniorMeta')}</span>
                        </span>
                        <span aria-hidden="true" className="text-[var(--sq-border-strong)]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-[var(--sq-accent)]">
                          {t('landing.phone.desk2Priority')}
                        </span>
                      </div>
                    </div>
                  </article>
                </div>
              </ScrollReveal>
            </div>
          </div>
        ) : null}

        {/* CHAPTER 2: WORKSPACES, DIGITAL ORDERS & INCLUSIVE ACCESS (Features 8–14) */}
        {show('business') || show('access') ? (
          <div className="space-y-6 pt-2">
            <ScrollReveal variant="fade-up">
              <div className="flex items-center justify-between border-b border-[var(--sq-border-subtle)] pb-3.5">
                <h3 className="text-sm font-semibold text-[var(--sq-text-strong)]">
                  02. {t('landing.stories.chapter2Label')}
                </h3>
                <button
                  type="button"
                  onClick={onLaunchDemo}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] whitespace-nowrap cursor-pointer"
                >
                  <span>{t('landing.showcase.tryDemo')}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </ScrollReveal>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-12">
              {/* 8. Customer Dashboard — Layered 3D Module Stack */}
              {show('business') ? (
                <ScrollReveal variant="fade-up" delayMs={0} className="lg:col-span-5">
                  <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[2rem] p-5 sm:p-6 flex flex-col justify-between gap-5">
                    <GeometricFeatureArt variant="customer-stack" />
                    <div className="space-y-2 flex-1">
                      <p className="text-xs font-medium text-[var(--sq-accent)]">
                        {t('landing.stories.s8Tag')}
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s8Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s8Desc')}
                      </p>
                    </div>
                  </article>
                </ScrollReveal>
              ) : null}

              {/* 9. Business Owner Dashboard — Architectural Console Grid */}
              {show('business') ? (
                <ScrollReveal variant="fade-up" delayMs={80} className="lg:col-span-7">
                  <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[2rem] p-5 sm:p-7 flex flex-col justify-between gap-5">
                    <GeometricFeatureArt variant="owner-console" />
                    <div className="flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-[var(--sq-accent)]">
                          {t('landing.stories.s9Tag')}
                        </p>
                        <h4 className="text-lg sm:text-xl font-bold text-[var(--sq-text-strong)]">
                          {t('landing.stories.s9Title')}
                        </h4>
                        <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                          {t('landing.stories.s9Desc')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:underline whitespace-nowrap self-start cursor-pointer"
                      >
                        <span>{t('landing.business.ownerDemoCta')}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                </ScrollReveal>
              ) : null}

              {/* 10. Staff Workspace — Focused Counter Console Visual */}
              {show('business') ? (
                <ScrollReveal variant="fade-up" delayMs={40} className="lg:col-span-4">
                  <article className="sq-obsidian-panel sq-depth-hover h-full rounded-[2rem] p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sq-accent-2)]">
                        <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('landing.stories.s10Tag')}</span>
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s10Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s10Desc')}
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[var(--sq-surface-muted)] border border-[var(--sq-border-subtle)] p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--sq-text-strong)] font-mono tabular-nums">
                          Desk 1 Console
                        </span>
                        <span className="font-semibold text-[var(--sq-success-text)]">
                          {t('landing.phone.serving')}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-center text-[11px] font-semibold">
                        <span className="rounded-xl bg-[var(--sq-success)] text-[#09090d] py-1.5">
                          {t('landing.phone.markCompleted')}
                        </span>
                        <span className="rounded-xl bg-[var(--sq-surface)] border border-[var(--sq-border)] text-[var(--sq-text-strong)] py-1.5">
                          {t('landing.phone.callNext')}
                        </span>
                      </div>
                    </div>
                  </article>
                </ScrollReveal>
              ) : null}

              {/* 11. Admin Dashboard — Verification & Governance Visual */}
              {show('business') ? (
                <ScrollReveal variant="fade-up" delayMs={100} className="lg:col-span-4">
                  <article className="sq-obsidian-panel sq-depth-hover h-full rounded-[2rem] p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sq-accent)]">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('landing.stories.s11Tag')}</span>
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s11Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s11Desc')}
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[var(--sq-surface-muted)] border border-[var(--sq-border-subtle)] p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--sq-text-strong)]">
                          <Building2 className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                          <span>Verification Queue</span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--sq-success-text)]">
                          Bhopal Live
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                        <div className="rounded-lg bg-[var(--sq-surface)] border border-[var(--sq-border-subtle)] px-2 py-1.5">
                          <p className="text-[10px] text-[var(--sq-text-subtle)]">Directory</p>
                          <p className="font-semibold text-[var(--sq-text-strong)]">OSM + Verified</p>
                        </div>
                        <div className="rounded-lg bg-[var(--sq-surface)] border border-[var(--sq-border-subtle)] px-2 py-1.5">
                          <p className="text-[10px] text-[var(--sq-text-subtle)]">Import</p>
                          <p className="font-semibold text-[var(--sq-text-strong)]">CSV</p>
                        </div>
                        <div className="rounded-lg bg-[var(--sq-surface)] border border-[var(--sq-border-subtle)] px-2 py-1.5">
                          <p className="text-[10px] text-[var(--sq-text-subtle)]">Audit</p>
                          <p className="font-semibold text-[var(--sq-accent)]">Logged</p>
                        </div>
                      </div>
                    </div>
                  </article>
                </ScrollReveal>
              ) : null}

              {/* 12. Digital Orders — Geometric Digital Receipt Visual */}
              {show('business') ? (
                <ScrollReveal variant="fade-up" delayMs={160} className="lg:col-span-4">
                  <article className="group sq-obsidian-panel sq-theme-card-interactive sq-depth-hover h-full rounded-[2rem] p-5 flex flex-col justify-between gap-4">
                    <GeometricFeatureArt variant="digital-bill" />
                    <div className="space-y-2 flex-1">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sq-accent-2)]">
                        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('landing.stories.s12Tag')}</span>
                      </p>
                      <h4 className="text-lg font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s12Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s12Desc')}
                      </p>
                    </div>
                  </article>
                </ScrollReveal>
              ) : null}

              {/* 13. Multilingual Support — Live Hindi / English Split UI Preview */}
              {show('access') ? (
                <ScrollReveal variant="fade-up" delayMs={60} className="lg:col-span-6">
                  <article className="sq-obsidian-panel sq-depth-hover h-full rounded-[2rem] p-6 sm:p-7 flex flex-col justify-between gap-5">
                    <div className="space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sq-accent)]">
                        <Languages className="h-4 w-4" aria-hidden="true" />
                        <span>{t('landing.stories.s13Tag')}</span>
                      </p>
                      <h4 className="text-lg sm:text-xl font-bold text-[var(--sq-text-strong)]">
                        {t('landing.stories.s13Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                        {t('landing.stories.s13Desc')}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-[var(--sq-surface-muted)] border border-[var(--sq-border)] p-4 space-y-1">
                        <p className="text-[11px] font-semibold text-[var(--sq-accent)]">English</p>
                        <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                          Token A-14 · Now Called
                        </p>
                        <p className="text-xs text-[var(--sq-text-muted)]">
                          Please proceed to Desk 1
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[var(--sq-surface-muted)] border border-[var(--sq-accent-border)] p-4 space-y-1">
                        <p className="text-[11px] font-semibold text-[var(--sq-accent-2)]">हिंदी</p>
                        <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                          टोकन A-14 · अभी बुलाया गया
                        </p>
                        <p className="text-xs text-[var(--sq-text-muted)]">
                          कृपया डेस्क 1 पर पधारें
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={toggleLanguage}
                      className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold self-start whitespace-nowrap cursor-pointer"
                    >
                      <Languages className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>
                        {language === 'en' ? 'Switch Live Preview to हिंदी' : 'Switch Live Preview to English'}
                      </span>
                    </button>
                  </article>
                </ScrollReveal>
              ) : null}

              {/* 14. Notifications — Layered Alert Preview on Obsidian */}
              {show('access') ? (
                <ScrollReveal variant="fade-up" delayMs={130} className="lg:col-span-6">
                  <article className="sq-hero-emerald sq-grain sq-depth-hover relative overflow-hidden h-full rounded-[2rem] border p-6 sm:p-7 flex flex-col justify-between gap-5">
                    <div className="sq-emerald-aura -bottom-16 -left-12 h-44 w-44 opacity-30" />
                    <div className="relative z-10 space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sq-gold)]">
                        <Bell className="h-4 w-4" aria-hidden="true" />
                        <span>{t('landing.stories.s14Tag')}</span>
                      </p>
                      <h4 className="text-lg sm:text-xl font-bold text-[var(--sq-cta-text)]">
                        {t('landing.stories.s14Title')}
                      </h4>
                      <p className="text-sm text-[var(--sq-cta-muted)] leading-relaxed">
                        {t('landing.stories.s14Desc')}
                      </p>
                    </div>

                    <ScrollDepthLayer layer="foreground" intensity={0.6} enableScale={false}>
                      <div className="relative z-10 space-y-2.5">
                        <div className="rounded-2xl bg-[var(--sq-surface-soft)] border border-[var(--sq-accent-border)] px-4 py-3 flex items-center justify-between gap-3 text-[var(--sq-text-strong)]">
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">
                              {language === 'hi'
                                ? 'आपकी बारी है · टोकन A-14'
                                : 'It is your turn · Token A-14'}
                            </p>
                            <p className="text-[11px] text-[var(--sq-text-muted)] truncate">
                              {language === 'hi'
                                ? 'कृपया डेस्क 1 पर अपना QR दिखाएँ'
                                : 'Please head to Desk 1 with your QR pass'}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-[var(--sq-success-text)] shrink-0">
                            Now
                          </span>
                        </div>
                        <div className="rounded-2xl bg-white/8 border border-white/12 px-4 py-2.5 flex items-center justify-between gap-3 text-[var(--sq-cta-text)]">
                          <p className="text-xs font-medium truncate">
                            {language === 'hi'
                              ? 'ऑर्डर #SQ-204 पिकअप के लिए तैयार है'
                              : 'Order #SQ-204 is ready for shop pickup'}
                          </p>
                          <span className="font-mono text-[11px] text-[var(--sq-gold)] shrink-0">
                            2m
                          </span>
                        </div>
                      </div>
                    </ScrollDepthLayer>
                  </article>
                </ScrollReveal>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
