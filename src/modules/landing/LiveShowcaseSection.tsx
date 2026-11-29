import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Monitor,
  QrCode,
  ShoppingBag,
  Ticket,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ScrollDepthLayer, ScrollReveal } from '../../components/ScrollReveal';
import { useLanguage } from '../../contexts/LanguageContext';
import type { TranslationKey } from '../../lib/i18n';
import { SectionOrbitalBackdrop } from './IndianDecorations';

type ShowcaseTab = 'customer' | 'business' | 'display';

const SHOWCASE_TABS: Array<{ id: ShowcaseTab; num: string; labelKey: TranslationKey }> = [
  { id: 'customer', num: '01', labelKey: 'landing.showcase.tabCustomer' },
  { id: 'business', num: '02', labelKey: 'landing.showcase.tabBusiness' },
  { id: 'display', num: '03', labelKey: 'landing.showcase.tabDisplay' },
];

export interface LiveShowcaseSectionProps {
  onLaunchDemo: () => void;
}

function ShowcaseTypographicBadge({
  numeral,
  caption,
}: {
  numeral: string;
  caption: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] px-5 py-4 flex items-center justify-between gap-4">
      <div className="sq-cinema-grid absolute inset-0 opacity-65" aria-hidden="true" />
      <div className="relative z-10 flex items-baseline gap-3 min-w-0">
        <span className="sq-display-numeral text-4xl sm:text-5xl shrink-0">{numeral}</span>
        <span className="text-xs font-medium text-[var(--sq-text-muted)] leading-snug">
          {caption}
        </span>
      </div>
      <svg viewBox="0 0 56 36" fill="none" className="relative z-10 h-9 w-14 shrink-0" aria-hidden="true">
        <path d="M4 28 C 18 8, 34 26, 52 8" stroke="var(--sq-accent)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="4" cy="28" r="2.5" fill="var(--sq-accent)" />
        <circle cx="28" cy="18" r="2.5" fill="var(--sq-accent-2)" />
        <circle cx="52" cy="8" r="2.8" fill="var(--sq-accent)" />
      </svg>
    </div>
  );
}

export function LiveShowcaseSection({ onLaunchDemo }: LiveShowcaseSectionProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('customer');

  return (
    <section id="showcase" className="relative overflow-hidden py-24 sm:py-32">
      <SectionOrbitalBackdrop align="center" />

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <ScrollReveal variant="fade-up">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-3.5">
              <p className="text-xs font-semibold tracking-wide text-[var(--sq-accent)]">
                {t('landing.showcase.eyebrow')}
              </p>
              <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--sq-text-strong)] leading-[1.08] [text-wrap:balance]">
                {t('landing.showcase.title')}
              </h2>
              <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                {t('landing.showcase.description')}
              </p>
            </div>

            <div
              className="sq-theme-segment inline-flex flex-wrap items-center gap-1 rounded-full p-1.5 border border-[var(--sq-border)] self-start"
              role="tablist"
              aria-label={t('landing.showcase.tabsAria')}
            >
              {SHOWCASE_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'sq-theme-segment-active'
                        : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
                    }`}
                  >
                    <span className="font-mono tabular-nums opacity-65 mr-1.5">{tab.num}</span>
                    {t(tab.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </ScrollReveal>

        {/* Floating Obsidian Monolith Stage with Emerging Lavender & Emerald Aura */}
        <ScrollReveal variant="stage" delayMs={80}>
          <div className="relative">
            <div className="sq-lavender-aura -top-12 left-1/2 -translate-x-1/2 h-56 w-[82%]" />
            <div className="sq-emerald-aura -bottom-12 right-8 h-48 w-64" />

            <div className="sq-obsidian-panel relative z-10 rounded-[2.5rem] p-6 sm:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-7 border-b border-[var(--sq-border-subtle)] text-xs text-[var(--sq-text-subtle)]">
                <span>{t('landing.showcase.stageCaption')}</span>
                <div className="flex items-center gap-5">
                  <Link
                    to="/explore"
                    className="font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] transition-colors whitespace-nowrap"
                  >
                    {t('landing.showcase.openDirectory')}
                  </Link>
                  <button
                    type="button"
                    onClick={onLaunchDemo}
                    className="font-semibold text-[var(--sq-text)] hover:text-[var(--sq-text-strong)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t('landing.showcase.tryDemo')}
                  </button>
                </div>
              </div>

              {activeTab === 'customer' ? (
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
                  <ScrollDepthLayer
                    layer="foreground"
                    intensity={0.55}
                    enableScale={false}
                    className="lg:col-span-7 space-y-5"
                  >
                    <div className="sq-token-3d-card relative overflow-hidden rounded-[2rem] p-6 space-y-5">
                      <div className="sq-ribbon-flow absolute inset-x-0 top-0 h-[2px]" aria-hidden="true" />
                      <div className="relative z-10 flex items-center justify-between text-xs text-[var(--sq-text-muted)]">
                        <span className="inline-flex items-center gap-2 font-semibold text-[var(--sq-text-strong)]">
                          <Ticket className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                          {t('landing.showcase.custScreenTitle')}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-[var(--sq-accent)]">
                          /tokens · {t('landing.phone.visualPreview')}
                        </span>
                      </div>

                      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div className="rounded-[1.4rem] bg-[var(--sq-surface-soft)] border border-[var(--sq-border)] p-4 text-[var(--sq-text-strong)]">
                          <p className="text-[11px] font-medium text-[var(--sq-text-muted)]">
                            {t('landing.showcase.activeToken')}
                          </p>
                          <p className="mt-1.5 text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
                            A-14
                          </p>
                          <p className="text-[11px] text-[var(--sq-text-muted)] mt-1">
                            {t('landing.phone.desk1Opd')}
                          </p>
                        </div>
                        <div className="rounded-[1.4rem] bg-[var(--sq-surface-soft)] border border-[var(--sq-sage-border)] p-4 text-[var(--sq-text-strong)]">
                          <p className="text-[11px] font-medium text-[var(--sq-text-muted)]">
                            {t('landing.showcase.nowServing')}
                          </p>
                          <p className="mt-1.5 text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-success)]">
                            A-11
                          </p>
                          <p className="text-[11px] text-[var(--sq-text-muted)] mt-1">
                            {t('landing.showcase.visitorsAhead')}
                          </p>
                        </div>
                        <div className="rounded-[1.4rem] bg-[var(--sq-surface-soft)] border border-[var(--sq-accent-border)] p-4 text-[var(--sq-text-strong)]">
                          <p className="text-[11px] font-medium text-[var(--sq-accent)]">
                            {t('landing.showcase.smartEta')}
                          </p>
                          <p className="mt-1.5 text-3xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
                            14m
                          </p>
                          <p className="text-[11px] text-[var(--sq-text-muted)] mt-1">
                            {t('landing.showcase.updatesAuto')}
                          </p>
                        </div>
                      </div>

                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--sq-text-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <QrCode className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                          {t('landing.showcase.qrSecretNote')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <ShoppingBag className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
                          {t('landing.showcase.billNote')}
                        </span>
                      </div>
                    </div>
                  </ScrollDepthLayer>

                  <div className="lg:col-span-5 space-y-5">
                    <ShowcaseTypographicBadge
                      numeral="01"
                      caption={t('landing.showcase.photoNoteCustomer')}
                    />
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--sq-text-strong)]">
                      {t('landing.showcase.custHeading')}
                    </h3>
                    <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                      {t('landing.showcase.custBody')}
                    </p>
                    <ul className="space-y-2.5 text-sm text-[var(--sq-text)]">
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-[var(--sq-accent-2)] mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{t('landing.showcase.custPoint1')}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-[var(--sq-accent-2)] mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{t('landing.showcase.custPoint2')}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="h-4 w-4 text-[var(--sq-accent-2)] mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{t('landing.showcase.custPoint3')}</span>
                      </li>
                    </ul>
                  </div>
                </div>
              ) : null}

              {activeTab === 'business' ? (
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
                  <ScrollDepthLayer
                    layer="foreground"
                    intensity={0.55}
                    enableScale={false}
                    className="lg:col-span-7"
                  >
                    <div className="sq-token-3d-card relative overflow-hidden rounded-[2rem] p-5 sm:p-6 space-y-4">
                      <div className="sq-ribbon-flow absolute inset-x-0 top-0 h-[2px]" aria-hidden="true" />
                      <div className="flex items-center justify-between border-b border-[var(--sq-border-subtle)] pb-3">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                          <span className="text-sm font-bold text-[var(--sq-text-strong)]">
                            {t('landing.showcase.bizConsoleTitle')}
                          </span>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-[var(--sq-text-subtle)]">
                          /business/queue · {t('landing.phone.visualPreview')}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-xl bg-[var(--sq-surface-soft)] border border-[var(--sq-border-subtle)] p-3.5">
                          <p className="text-xs text-[var(--sq-text-subtle)]">
                            {t('landing.phone.waitingLabel')}
                          </p>
                          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--sq-text-strong)]">
                            7
                          </p>
                        </div>
                        <div className="rounded-xl bg-[var(--sq-surface-soft)] border border-[var(--sq-border-subtle)] p-3.5">
                          <p className="text-xs text-[var(--sq-text-subtle)]">
                            {t('landing.showcase.activeDesks')}
                          </p>
                          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--sq-accent)]">
                            2
                          </p>
                        </div>
                        <div className="rounded-xl bg-[var(--sq-surface-soft)] border border-[var(--sq-border-subtle)] p-3.5">
                          <p className="text-xs text-[var(--sq-text-subtle)]">
                            {t('landing.showcase.servedToday')}
                          </p>
                          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--sq-accent-2)]">
                            34
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {[
                          {
                            token: 'P-03',
                            labelKey: 'landing.showcase.row1Label' as TranslationKey,
                            statusKey: 'landing.showcase.row1Status' as TranslationKey,
                          },
                          {
                            token: 'A-12',
                            labelKey: 'landing.showcase.row2Label' as TranslationKey,
                            statusKey: 'landing.showcase.row2Status' as TranslationKey,
                          },
                          {
                            token: 'A-13',
                            labelKey: 'landing.showcase.row3Label' as TranslationKey,
                            statusKey: 'landing.showcase.row3Status' as TranslationKey,
                          },
                        ].map((row) => (
                          <div
                            key={row.token}
                            className="rounded-xl bg-[var(--sq-surface-soft)] border border-[var(--sq-border-subtle)] px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono tabular-nums text-sm font-bold text-[var(--sq-text-strong)]">
                                {row.token}
                              </span>
                              <span className="text-xs text-[var(--sq-text-muted)] truncate">
                                {t(row.labelKey)}
                              </span>
                            </div>
                            <span className="text-xs font-semibold text-[var(--sq-accent)] whitespace-nowrap shrink-0">
                              {t(row.statusKey)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </ScrollDepthLayer>

                  <div className="lg:col-span-5 space-y-5">
                    <ShowcaseTypographicBadge
                      numeral="02"
                      caption={t('landing.showcase.photoNoteBusiness')}
                    />
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--sq-text-strong)]">
                      {t('landing.showcase.bizHeading')}
                    </h3>
                    <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                      {t('landing.showcase.bizBody')}
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className="sq-btn-primary inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{t('landing.showcase.launchOwnerDemo')}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeTab === 'display' ? (
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
                  <ScrollDepthLayer
                    layer="foreground"
                    intensity={0.55}
                    enableScale={false}
                    className="lg:col-span-7"
                  >
                    <div className="sq-token-3d-card relative overflow-hidden rounded-[2rem] p-6 space-y-5">
                      <div className="sq-ribbon-flow absolute inset-x-0 top-0 h-[2px]" aria-hidden="true" />
                      <div className="relative z-10 flex items-center justify-between border-b border-[var(--sq-border-subtle)] pb-3">
                        <div className="flex items-center gap-2">
                          <Monitor className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                          <span className="text-sm font-bold text-[var(--sq-text-strong)]">
                            {t('landing.showcase.displayTitle')}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-[var(--sq-accent)]">
                          /live/:slug · {t('landing.phone.visualPreview')}
                        </span>
                      </div>

                      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="rounded-[1.5rem] bg-[var(--sq-surface-soft)] border border-[var(--sq-border)] p-5 text-center space-y-1">
                          <p className="text-xs text-[var(--sq-text-muted)] font-medium">
                            {t('landing.phone.desk1Opd')}
                          </p>
                          <p className="sq-display-numeral text-5xl font-mono">
                            A-11
                          </p>
                          <p className="text-xs font-semibold text-[var(--sq-success)]">
                            {t('landing.showcase.proceedCounter')}
                          </p>
                        </div>
                        <div className="rounded-[1.5rem] bg-[var(--sq-surface-soft)] border border-[var(--sq-accent-border)] p-5 text-center space-y-1">
                          <p className="text-xs text-[var(--sq-accent)] font-medium">
                            {t('landing.phone.desk2Priority')}
                          </p>
                          <p className="sq-display-numeral text-5xl font-mono">
                            P-03
                          </p>
                          <p className="text-xs font-semibold text-[var(--sq-accent)]">
                            {t('landing.showcase.priorityLaneActive')}
                          </p>
                        </div>
                      </div>

                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--sq-border-subtle)] text-xs text-[var(--sq-text-muted)]">
                        <span className="inline-flex items-center gap-2">
                          <Users className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                          {t('landing.showcase.upNext')}{' '}
                          <span className="font-mono tabular-nums font-bold text-[var(--sq-text-strong)]">
                            A-12 · A-13 · A-14
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-[var(--sq-accent-2)]" aria-hidden="true" />
                          {t('landing.showcase.autoRefresh')}
                        </span>
                      </div>
                    </div>
                  </ScrollDepthLayer>

                  <div className="lg:col-span-5 space-y-5">
                    <ShowcaseTypographicBadge
                      numeral="03"
                      caption={t('landing.showcase.photoNoteDisplay')}
                    />
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--sq-text-strong)]">
                      {t('landing.showcase.displayHeading')}
                    </h3>
                    <p className="text-sm text-[var(--sq-text-muted)] leading-relaxed">
                      {t('landing.showcase.displayBody')}
                    </p>
                    <p className="text-xs text-[var(--sq-text-subtle)]">
                      {t('landing.showcase.displayFootnote')}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
