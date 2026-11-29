import {
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  HeartHandshake,
  Layers,
  MapPin,
  QrCode,
  ReceiptText,
  ShieldCheck,
  SlidersHorizontal,
  Ticket,
  Users,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedTokenStatusLabel } from '../lib/i18n';
import { BHOPAL_LOCALITIES } from '../lib/location';
import type { RankedBusinessItem } from '../lib/ranking';
import type { CustomerTokenLiveView } from '../services';
import { QrCodeImage } from './QrCodeImage';

/* ============================================================================
   1. 3D GLASSMORPHISM DIGITAL TOKEN CARD
   - Displays genuine live SmartQ token data when a customer has an active token
   - Otherwise binds to a real Bhopal SmartQ business listing (with real scannable
     check-in QR) or a clearly marked interactive preview pass — never fake live data
   ============================================================================ */

export interface DigitalTokenCard3DProps {
  liveToken?: CustomerTokenLiveView | null;
  liveBusiness?: RankedBusinessItem | null;
  mode?: 'hero' | 'compact' | 'auth';
  className?: string;
}

export function DigitalTokenCard3D({
  liveToken = null,
  liveBusiness = null,
  mode = 'hero',
  className = '',
}: DigitalTokenCard3DProps) {
  const { language, t } = useLanguage();
  const reducedMotion = useReducedMotion();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-y * 8).toFixed(2)),
      ry: Number((x * 10).toFixed(2)),
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://smartq.local';

  // Determine real data source: Active user token > Live Bhopal business > Clean Preview
  const hasRealUserToken = Boolean(liveToken?.token);
  const hasRealBusiness = !hasRealUserToken && Boolean(liveBusiness);

  const qrValue = hasRealUserToken && liveToken
    ? JSON.stringify({
        tokenId: liveToken.token.id,
        businessId: liveToken.token.business_id,
        qrSecret: liveToken.token.qr_secret ?? liveToken.token.display_token,
      })
    : hasRealBusiness && liveBusiness?.slug
      ? `${origin}/shop/${encodeURIComponent(liveBusiness.slug)}?checkin=qr`
      : `${origin}/explore`;

  const headerKicker = hasRealUserToken
    ? t('landing.hero.floatTokenLabel')
    : hasRealBusiness
      ? liveBusiness?.is_verified
        ? t('shop.statusOpen')
        : 'OpenStreetMap — Unverified'
      : mode === 'auth'
        ? 'SmartQ Digital Queue Pass'
        : t('landing.phone.visualPreview');

  const primaryTitle = hasRealUserToken && liveToken
    ? liveToken.token.business_name || 'SmartQ Queue'
    : hasRealBusiness && liveBusiness
      ? liveBusiness.name
      : 'SmartQ 2.0 · Bhopal';

  const secondarySubtitle = hasRealUserToken && liveToken
    ? [liveToken.token.service_name, liveToken.token.counter_name].filter(Boolean).join(' · ') ||
      t('tokens.labelToken')
    : hasRealBusiness && liveBusiness
      ? [liveBusiness.locality || liveBusiness.city || 'Bhopal', liveBusiness.category].filter(Boolean).join(' · ')
      : t('landing.hero.sceneCaption');

  const displayTokenCode = hasRealUserToken && liveToken
    ? liveToken.token.display_token
    : hasRealBusiness && liveBusiness
      ? liveBusiness.supports_smartq_booking
        ? 'QR'
        : 'DIR'
      : 'SQ-01';

  const statusText = hasRealUserToken && liveToken
    ? getLocalizedTokenStatusLabel(language, liveToken.token.status)
    : hasRealBusiness && liveBusiness
      ? liveBusiness.queue_paused
        ? t('shop.statusPaused')
        : liveBusiness.supports_smartq_booking
          ? t('shop.statusOpen')
          : t('shop.statusDisabled')
      : mode === 'auth'
        ? 'RLS Protected'
        : t('landing.phone.visualPreview');

  const etaLabel = hasRealUserToken && liveToken
    ? liveToken.queuePaused
      ? t('tokens.etaPaused')
      : liveToken.estimatedWaitMinutes !== null
        ? `~${liveToken.estimatedWaitMinutes} min`
        : t('tokens.etaUnavailable')
    : hasRealBusiness && liveBusiness
      ? liveBusiness.supports_smartq_booking
        ? t('shop.joinQueueTitle')
        : 'OpenStreetMap — Unverified'
      : 'Live ETA Sync';

  const aheadOrServingText = hasRealUserToken && liveToken
    ? liveToken.nowServingToken
      ? `${t('tokens.labelNowServing')}: ${liveToken.nowServingToken} · ${liveToken.positionAhead} ${t('landing.phone.ahead')}`
      : `${liveToken.positionAhead} ${t('landing.phone.ahead')}`
    : hasRealBusiness && liveBusiness
      ? liveBusiness.locality
        ? `${liveBusiness.locality} · Bhopal`
        : 'Bhopal Directory'
      : `${BHOPAL_LOCALITIES.length} Bhopal Localities`;

  const destinationLink = hasRealUserToken
    ? '/tokens'
    : hasRealBusiness && liveBusiness?.slug
      ? `/shop/${encodeURIComponent(liveBusiness.slug)}`
      : '/explore';

  const isCompact = mode === 'compact';

  return (
    <div
      className={`sq-token-3d-stage relative w-full ${className}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Back depth ghost card for realistic 3D stacked glass parallax */}
      {!isCompact ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 -top-2.5 bottom-3 rounded-[2rem] border border-[var(--sq-accent-border)] bg-[var(--sq-surface-soft)]/55 backdrop-blur-md transition-transform duration-300"
          style={
            reducedMotion
              ? undefined
              : {
                  transform: `translate3d(${tilt.ry * -0.55}px, ${tilt.rx * 0.45 - 4}px, -24px) scale(0.96)`,
                }
          }
        />
      ) : null}

      <div
        className={`sq-token-3d-card relative z-10 overflow-hidden rounded-[2rem] ${
          isCompact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
        }`}
        style={
          reducedMotion
            ? undefined
            : {
                transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              }
        }
      >
        <div className="sq-token-3d-sheen" aria-hidden="true" />

        {/* Top luminous gradient ribbon edge */}
        <div
          aria-hidden="true"
          className="sq-ribbon-flow absolute inset-x-0 top-0 h-[2px]"
        />

        {/* Ambient interior purple + emerald edge lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 h-40 w-40 rounded-full bg-[#a78bfa]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-[#34d399]/16 blur-3xl"
        />

        <div className="relative z-10 space-y-4">
          {/* Header Metadata Line (Zero-Pill Typography) */}
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--sq-accent)] min-w-0">
              <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{headerKicker}</span>
            </span>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-[var(--sq-accent-2)] whitespace-nowrap shrink-0">
              {statusText}
            </span>
          </div>

          {/* Core 3D Pass Display: Oversized Token Typography + Real Scannable QR */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <p className="text-[11px] font-medium text-[var(--sq-text-subtle)] truncate">
                {primaryTitle}
              </p>
              <p
                className={`sq-display-numeral font-mono ${
                  isCompact ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-[3.5rem]'
                }`}
              >
                {displayTokenCode}
              </p>
              <p className="text-xs text-[var(--sq-text-muted)] truncate">
                {secondarySubtitle}
              </p>
            </div>

            {/* Crisp Framed Real QR Visual */}
            <div className="shrink-0 rounded-2xl bg-white p-2 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.65)] ring-1 ring-white/25">
              <QrCodeImage
                value={qrValue}
                size={isCompact ? 76 : 92}
                alt={`SmartQ QR for ${primaryTitle}`}
                className="rounded-lg"
              />
            </div>
          </div>

          {/* Subtle Ticket Perforation Divider */}
          <div className="relative flex items-center py-0.5" aria-hidden="true">
            <div className="w-full border-t border-dashed border-[var(--sq-border-strong)] opacity-60" />
          </div>

          {/* Bottom Metrics Row */}
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-[var(--sq-text)]">
              <Clock className="h-3.5 w-3.5 text-[var(--sq-accent-2)] shrink-0" aria-hidden="true" />
              <span className="font-mono tabular-nums font-semibold truncate">{etaLabel}</span>
            </div>
            <Link
              to={destinationLink}
              className="font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              {hasRealUserToken ? t('shop.viewMyToken') : t('landing.phone.viewProfile')}
            </Link>
          </div>

          {!isCompact ? (
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-[var(--sq-text-muted)]">
              <span className="inline-flex items-center gap-1.5 truncate">
                <MapPin className="h-3 w-3 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                <span className="truncate">{aheadOrServingText}</span>
              </span>
              <span className="font-mono tabular-nums text-[10px] text-[var(--sq-text-subtle)] whitespace-nowrap shrink-0">
                SmartQ 2.0
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   2. OVERSIZED ANIMATED STEP NUMERAL + ABSTRACT 3D GEOMETRIC EMBLEM
   - Replaces decorative step photos in "How SmartQ Works"
   ============================================================================ */

export type StepVisualKind = 'discover' | 'book' | 'track' | 'complete';

export function StepGeometricHeader({
  number,
  kind,
}: {
  number: string;
  kind: StepVisualKind;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] px-4 py-5 flex items-center justify-between gap-3">
      <div className="sq-cinema-grid absolute inset-0 opacity-65" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 -right-8 h-24 w-24 rounded-full bg-[#a78bfa]/18 blur-2xl"
      />

      {/* Oversized Bold Tabular Numeral */}
      <span className="sq-display-numeral relative z-10 text-5xl sm:text-[3.5rem] select-none">
        {number}
      </span>

      {/* Bespoke Lightweight Abstract SVG/CSS Emblem */}
      <div className="relative z-10 h-16 w-20 flex items-center justify-center shrink-0" aria-hidden="true">
        {kind === 'discover' ? (
          <svg viewBox="0 0 80 64" fill="none" className="h-16 w-20">
            <circle cx="40" cy="32" r="24" stroke="var(--sq-accent)" strokeWidth="1" strokeDasharray="3 5" opacity="0.65" />
            <circle cx="40" cy="32" r="14" stroke="var(--sq-accent-2)" strokeWidth="1" opacity="0.7" />
            <line x1="16" y1="42" x2="40" y2="32" stroke="var(--sq-accent)" strokeWidth="1" opacity="0.55" />
            <line x1="40" y1="32" x2="64" y2="20" stroke="var(--sq-accent-2)" strokeWidth="1" opacity="0.6" />
            <circle cx="40" cy="32" r="4" fill="var(--sq-accent)" />
            <circle cx="64" cy="20" r="2.8" fill="var(--sq-accent-2)" />
            <circle cx="16" cy="42" r="2.5" fill="var(--sq-accent)" opacity="0.75" />
          </svg>
        ) : null}

        {kind === 'book' ? (
          <div className="sq-prism-surface relative h-14 w-16 rounded-xl p-2 flex flex-col justify-between transform -rotate-6 group-hover:rotate-0 transition-transform duration-300">
            <div className="flex items-center justify-between">
              <QrCode className="h-4 w-4 text-[var(--sq-accent)]" />
              <span className="font-mono text-[9px] font-bold text-[var(--sq-accent-2)]">QR</span>
            </div>
            <div className="h-1 w-full rounded-full sq-ribbon-bar" />
          </div>
        ) : null}

        {kind === 'track' ? (
          <svg viewBox="0 0 80 64" fill="none" className="h-16 w-20">
            <defs>
              <linearGradient id="sqStepWave" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--sq-accent)" />
                <stop offset="100%" stopColor="var(--sq-accent-2)" />
              </linearGradient>
            </defs>
            <path d="M8 46 Q 24 14, 42 32 T 74 18" stroke="url(#sqStepWave)" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M8 52 Q 26 28, 44 42 T 74 30" stroke="var(--sq-accent)" strokeWidth="1" strokeDasharray="3 4" opacity="0.45" />
            <circle cx="42" cy="32" r="3.5" fill="var(--sq-accent)" />
            <circle cx="74" cy="18" r="3.5" fill="var(--sq-accent-2)" />
          </svg>
        ) : null}

        {kind === 'complete' ? (
          <div className="sq-prism-surface relative h-14 w-16 rounded-xl p-2 flex flex-col justify-between transform rotate-6 group-hover:rotate-0 transition-transform duration-300">
            <div className="flex items-center justify-between">
              <ReceiptText className="h-4 w-4 text-[var(--sq-accent-2)]" />
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--sq-accent)]" />
            </div>
            <div className="space-y-1">
              <div className="h-1 w-9 rounded-full bg-[var(--sq-accent)]/50" />
              <div className="h-1 w-6 rounded-full bg-[var(--sq-accent-2)]/50" />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ============================================================================
   3. CONNECTED NODE TOPOLOGY & ORBITAL NETWORK VISUALS
   - Variant "bhopal": Real Bhopal locality constellation for Our Vision
   - Variant "counters": Live multi-counter routing graph for For Businesses
   ============================================================================ */

export function ConnectedNodeTopology({
  variant,
  liveBusinessCount = null,
}: {
  variant: 'bhopal' | 'counters';
  liveBusinessCount?: number | null;
}) {
  const featuredLocalities = BHOPAL_LOCALITIES.slice(0, 6);

  if (variant === 'counters') {
    const counterNodes = [
      { id: '01', name: 'Desk 01', role: 'General Queue', tone: 'text-[var(--sq-accent)]' },
      { id: '02', name: 'Desk 02', role: 'Senior 2:1 Lane', tone: 'text-[var(--sq-accent-2)]' },
      { id: '03', name: 'QR Gate', role: 'Instant Check-In', tone: 'text-[var(--sq-accent)]' },
    ];

    return (
      <div className="sq-obsidian-panel relative overflow-hidden rounded-[2rem] p-5 sm:p-6 space-y-5">
        <div className="sq-cinema-grid absolute inset-0 opacity-65" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 -right-10 h-40 w-40 rounded-full bg-[#a78bfa]/18 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -left-10 h-36 w-36 rounded-full bg-[#34d399]/16 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-2 font-semibold text-[var(--sq-text-strong)]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
            <span>Synchronized Counter Graph</span>
          </span>
          <span className="font-mono tabular-nums text-[11px] text-[var(--sq-accent-2)]">
            Realtime Sync
          </span>
        </div>

        {/* Flowing SVG Connected Counter Graph */}
        <div className="relative z-10 py-1" aria-hidden="true">
          <svg viewBox="0 0 320 96" fill="none" className="w-full h-24">
            <defs>
              <linearGradient id="sqCounterRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--sq-accent)" />
                <stop offset="55%" stopColor="var(--sq-accent)" stopOpacity="0.8" />
                <stop offset="100%" stopColor="var(--sq-accent-2)" />
              </linearGradient>
            </defs>
            <path
              d="M28 48 C 92 48, 108 18, 166 18 L 288 18"
              stroke="url(#sqCounterRibbon)"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <path
              d="M28 48 C 96 48, 114 48, 166 48 L 288 48"
              stroke="var(--sq-accent-2)"
              strokeWidth="1.5"
              strokeDasharray="4 6"
              opacity="0.75"
            />
            <path
              d="M28 48 C 92 48, 108 78, 166 78 L 288 78"
              stroke="var(--sq-accent)"
              strokeWidth="1.5"
              opacity="0.6"
            />
            <circle cx="28" cy="48" r="7" fill="var(--sq-surface)" stroke="var(--sq-accent)" strokeWidth="2" />
            <circle cx="166" cy="18" r="5" fill="var(--sq-accent)" />
            <circle cx="166" cy="48" r="5" fill="var(--sq-accent-2)" />
            <circle cx="166" cy="78" r="5" fill="var(--sq-accent)" opacity="0.85" />
            <circle cx="288" cy="18" r="4" fill="var(--sq-accent-2)" />
            <circle cx="288" cy="48" r="4" fill="var(--sq-accent)" />
            <circle cx="288" cy="78" r="4" fill="var(--sq-accent-2)" />
          </svg>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-2.5 border-t border-[var(--sq-border-subtle)] pt-4">
          {counterNodes.map((node) => (
            <div key={node.id} className="space-y-0.5 min-w-0">
              <p className={`font-mono tabular-nums text-xs font-bold ${node.tone}`}>
                {node.id} · {node.name}
              </p>
              <p className="text-[11px] text-[var(--sq-text-muted)] truncate">{node.role}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Variant: "bhopal" — Orbital Bhopal Locality Topology
  return (
    <div className="sq-obsidian-panel relative overflow-hidden rounded-[2.25rem] p-6 sm:p-7 space-y-6">
      <div className="sq-cinema-grid absolute inset-0 opacity-75" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 h-48 w-64 rounded-full bg-[#a78bfa]/24 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-12 h-44 w-44 rounded-full bg-[#34d399]/18 blur-3xl"
      />

      {/* Top Real Stat Anchor */}
      <div className="relative z-10 flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--sq-accent)]">
            Bhopal Network · MP
          </p>
          <p className="sq-display-numeral text-5xl sm:text-6xl">
            {liveBusinessCount !== null ? `${liveBusinessCount}+` : BHOPAL_LOCALITIES.length}
          </p>
          <p className="text-xs text-[var(--sq-text-muted)]">
            {liveBusinessCount !== null
              ? `Indexed Bhopal services across ${BHOPAL_LOCALITIES.length} localities`
              : 'Mapped Bhopal neighborhood localities'}
          </p>
        </div>

        {/* Concentric Animated Orbital Constellation */}
        <svg viewBox="0 0 132 132" fill="none" className="h-28 w-28 shrink-0" aria-hidden="true">
          <circle
            cx="66"
            cy="66"
            r="58"
            stroke="var(--sq-accent)"
            strokeWidth="1"
            strokeDasharray="4 6"
            className="sq-decor-spin origin-center"
            opacity="0.55"
          />
          <circle
            cx="66"
            cy="66"
            r="38"
            stroke="var(--sq-accent-2)"
            strokeWidth="1"
            opacity="0.65"
          />
          <line x1="66" y1="66" x2="108" y2="34" stroke="var(--sq-accent)" strokeWidth="1" opacity="0.55" />
          <line x1="66" y1="66" x2="28" y2="42" stroke="var(--sq-accent-2)" strokeWidth="1" opacity="0.55" />
          <line x1="66" y1="66" x2="96" y2="102" stroke="var(--sq-accent)" strokeWidth="1" opacity="0.5" />
          <line x1="66" y1="66" x2="32" y2="96" stroke="var(--sq-accent-2)" strokeWidth="1" opacity="0.5" />
          <circle cx="66" cy="66" r="6" fill="var(--sq-accent)" />
          <circle cx="108" cy="34" r="3.5" fill="var(--sq-accent-2)" />
          <circle cx="28" cy="42" r="3" fill="var(--sq-accent)" />
          <circle cx="96" cy="102" r="3" fill="var(--sq-accent-2)" />
          <circle cx="32" cy="96" r="2.8" fill="var(--sq-accent)" />
        </svg>
      </div>

      {/* Real Bhopal Localities Grid */}
      <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 border-t border-[var(--sq-border-subtle)] pt-4 text-xs">
        {featuredLocalities.map((loc, idx) => (
          <div key={loc.id} className="flex items-center gap-2 min-w-0 text-[var(--sq-text)]">
            <span className="font-mono tabular-nums text-[10px] font-bold text-[var(--sq-accent)] shrink-0">
              0{idx + 1}
            </span>
            <span className="truncate">{loc.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   4. BESPOKE FEATURE STORY GEOMETRIC VISUALS (Replaces Decorative Card Images)
   ============================================================================ */

export type FeatureArtVariant =
  | 'discovery'
  | 'radar'
  | 'token-qr'
  | 'priority-ratio'
  | 'customer-stack'
  | 'owner-console'
  | 'digital-bill';

export function GeometricFeatureArt({
  variant,
  liveBusinesses = [],
}: {
  variant: FeatureArtVariant;
  liveBusinesses?: RankedBusinessItem[];
}) {
  if (variant === 'discovery') {
    const previewBiz = liveBusinesses.slice(0, 2);
    return (
      <div className="relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-5 space-y-4">
        <div className="sq-cinema-grid absolute inset-0 opacity-75" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 right-6 h-32 w-44 rounded-full bg-[#a78bfa]/20 blur-3xl"
        />

        <div className="relative z-10 flex items-end justify-between gap-4">
          <div className="space-y-1">
            <span className="sq-display-numeral text-5xl sm:text-6xl">01</span>
            <p className="text-xs font-medium text-[var(--sq-text-muted)]">
              Bhopal Service Directory
            </p>
          </div>
          <svg viewBox="0 0 120 52" fill="none" className="h-12 w-28 shrink-0" aria-hidden="true">
            <path d="M6 38 C 34 10, 66 44, 114 14" stroke="var(--sq-accent)" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="6" cy="38" r="3" fill="var(--sq-accent)" />
            <circle cx="58" cy="27" r="3.5" fill="var(--sq-accent-2)" />
            <circle cx="114" cy="14" r="3" fill="var(--sq-accent)" />
          </svg>
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {previewBiz.length > 0 ? (
            previewBiz.map((biz) => (
              <div
                key={biz.id}
                className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--sq-text-strong)] truncate">
                    {biz.name}
                  </p>
                  <p className="text-[11px] text-[var(--sq-text-muted)] truncate">
                    {biz.locality || biz.city || 'Bhopal'}
                  </p>
                </div>
                <span className="font-mono text-[10px] font-semibold text-[var(--sq-accent-2)] shrink-0">
                  {biz.supports_smartq_booking ? 'Bookable' : 'Listed'}
                </span>
              </div>
            ))
          ) : (
            <>
              <div className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--sq-text-strong)]">Clinics & Hospitals</span>
                <span className="font-mono text-[10px] text-[var(--sq-accent)]">Bhopal</span>
              </div>
              <div className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--sq-text-strong)]">Salons & Pharmacies</span>
                <span className="font-mono text-[10px] text-[var(--sq-accent-2)]">Verified</span>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'radar') {
    return (
      <div className="relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-5 flex items-center justify-between gap-4">
        <div className="sq-cinema-grid absolute inset-0 opacity-70" aria-hidden="true" />
        <div className="relative z-10 space-y-1.5">
          <span className="sq-display-numeral text-5xl">02</span>
          <p className="text-xs font-semibold text-[var(--sq-text-strong)] flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-[var(--sq-accent-2)]" aria-hidden="true" />
            <span>MP Nagar · Arera · New Market</span>
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[var(--sq-text-muted)]">
            {BHOPAL_LOCALITIES.length} mapped localities · GPS radius
          </p>
        </div>

        <svg viewBox="0 0 100 100" fill="none" className="relative z-10 h-24 w-24 shrink-0" aria-hidden="true">
          <circle cx="50" cy="50" r="44" stroke="var(--sq-accent)" strokeWidth="0.9" strokeDasharray="3 5" className="sq-decor-spin origin-center" opacity="0.6" />
          <circle cx="50" cy="50" r="28" stroke="var(--sq-accent-2)" strokeWidth="0.9" opacity="0.7" />
          <circle cx="50" cy="50" r="12" stroke="var(--sq-accent)" strokeWidth="0.9" opacity="0.8" />
          <circle cx="50" cy="50" r="4" fill="var(--sq-accent)" />
          <circle cx="76" cy="30" r="3" fill="var(--sq-accent-2)" />
          <circle cx="28" cy="68" r="2.8" fill="var(--sq-accent)" />
        </svg>
      </div>
    );
  }

  if (variant === 'token-qr') {
    return (
      <DigitalTokenCard3D
        liveBusiness={liveBusinesses[0] ?? null}
        mode="compact"
      />
    );
  }

  if (variant === 'priority-ratio') {
    return (
      <div className="relative overflow-hidden rounded-[1.75rem] border border-[var(--sq-accent-border)] bg-[var(--sq-surface-soft)] p-6 space-y-5 w-full">
        <div className="sq-cinema-grid absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-8 h-36 w-36 rounded-full bg-[#a78bfa]/22 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-12 -left-8 h-32 w-32 rounded-full bg-[#34d399]/18 blur-3xl"
        />

        <div className="relative z-10 flex items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--sq-accent)] inline-flex items-center gap-1.5">
              <HeartHandshake className="h-3.5 w-3.5 text-[var(--sq-accent-2)]" aria-hidden="true" />
              <span>Fair Turn Balancing</span>
            </p>
            <p className="sq-display-numeral text-6xl sm:text-7xl">2:1</p>
          </div>
          <div className="text-right space-y-1">
            <p className="font-mono text-xs font-bold text-[var(--sq-accent-2)]">Senior Priority</p>
            <p className="text-[11px] text-[var(--sq-text-muted)]">Zero starvation</p>
          </div>
        </div>

        {/* Connected Dual-Lane Flow Diagram */}
        <svg viewBox="0 0 300 68" fill="none" className="relative z-10 w-full h-16" aria-hidden="true">
          <path d="M16 20 H 190 C 224 20, 232 34, 284 34" stroke="var(--sq-accent)" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 50 H 190 C 224 50, 232 34, 284 34" stroke="var(--sq-accent-2)" strokeWidth="1.6" strokeDasharray="4 5" strokeLinecap="round" />
          <circle cx="48" cy="20" r="5" fill="var(--sq-accent)" />
          <circle cx="112" cy="20" r="5" fill="var(--sq-accent)" />
          <circle cx="80" cy="50" r="4.5" fill="var(--sq-accent-2)" />
          <circle cx="284" cy="34" r="6" fill="var(--sq-surface)" stroke="var(--sq-accent-2)" strokeWidth="2" />
        </svg>

        <div className="relative z-10 flex items-center justify-between text-[11px] text-[var(--sq-text-muted)] font-mono tabular-nums">
          <span>Priority Lane · 2 turns</span>
          <span>Standard Lane · 1 turn</span>
        </div>
      </div>
    );
  }

  if (variant === 'customer-stack') {
    return (
      <div className="relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-5 space-y-4">
        <div className="sq-cinema-grid absolute inset-0 opacity-65" aria-hidden="true" />
        <div className="relative z-10 flex items-center justify-between">
          <span className="sq-display-numeral text-5xl">08</span>
          <Layers className="h-5 w-5 text-[var(--sq-accent)]" aria-hidden="true" />
        </div>
        <div className="relative z-10 grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-xl bg-[var(--sq-surface)] border border-[var(--sq-accent-border)] p-2.5 space-y-1">
            <Ticket className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
            <p className="font-semibold text-[var(--sq-text-strong)]">Tokens</p>
            <p className="font-mono text-[10px] text-[var(--sq-text-muted)]">/tokens</p>
          </div>
          <div className="rounded-xl bg-[var(--sq-surface)] border border-[var(--sq-accent-2-border)] p-2.5 space-y-1">
            <ReceiptText className="h-3.5 w-3.5 text-[var(--sq-accent-2)]" aria-hidden="true" />
            <p className="font-semibold text-[var(--sq-text-strong)]">Bills</p>
            <p className="font-mono text-[10px] text-[var(--sq-text-muted)]">/orders</p>
          </div>
          <div className="rounded-xl bg-[var(--sq-surface)] border border-[var(--sq-border-subtle)] p-2.5 space-y-1">
            <Clock className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
            <p className="font-semibold text-[var(--sq-text-strong)]">History</p>
            <p className="font-mono text-[10px] text-[var(--sq-text-muted)]">/history</p>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'owner-console') {
    return (
      <div className="relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-5 space-y-4">
        <div className="sq-cinema-grid absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 right-4 h-32 w-44 rounded-full bg-[#34d399]/18 blur-3xl"
        />
        <div className="relative z-10 flex items-end justify-between gap-4">
          <div>
            <span className="sq-display-numeral text-5xl sm:text-6xl">09</span>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <div className="text-right">
              <p className="text-[10px] text-[var(--sq-text-subtle)]">Workspace</p>
              <p className="font-bold text-[var(--sq-accent)]">/business/queue</p>
            </div>
            <Building2 className="h-5 w-5 text-[var(--sq-accent-2)]" aria-hidden="true" />
          </div>
        </div>
        <div className="relative z-10 h-[2px] w-full rounded-full sq-ribbon-flow" aria-hidden="true" />
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-medium text-[var(--sq-text)]">
          <div className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3 py-2">
            Counters
          </div>
          <div className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3 py-2">
            Priority Rules
          </div>
          <div className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3 py-2">
            Shop A4 QR
          </div>
          <div className="rounded-xl bg-[var(--sq-surface)]/90 border border-[var(--sq-border-subtle)] px-3 py-2">
            Catalogue
          </div>
        </div>
      </div>
    );
  }

  // Variant: 'digital-bill'
  return (
    <div className="relative overflow-hidden rounded-[1.5rem] border border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] p-5 space-y-3.5">
      <div className="sq-cinema-grid absolute inset-0 opacity-65" aria-hidden="true" />
      <div className="relative z-10 flex items-center justify-between">
        <span className="sq-display-numeral text-5xl">12</span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--sq-accent-2)]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>PDF Receipt</span>
        </span>
      </div>
      <div className="relative z-10 rounded-xl bg-[var(--sq-surface)] border border-[var(--sq-border-subtle)] p-3.5 space-y-2 text-xs">
        <div className="flex items-center justify-between font-mono text-[11px]">
          <span className="text-[var(--sq-text-strong)] font-semibold">Digital Bill</span>
          <span className="text-[var(--sq-accent)]">Pay at Shop</span>
        </div>
        <div className="border-t border-dashed border-[var(--sq-border-strong)] opacity-60" />
        <div className="flex items-center justify-between text-[11px] text-[var(--sq-text-muted)]">
          <span>Catalogue & Pickup</span>
          <span className="text-[var(--sq-accent-2)] font-semibold">Verified</span>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   5. COMPACT ORBITAL GRID EMBLEM (For Explore Page Header)
   ============================================================================ */

export function OrbitalGridEmblem({
  count,
  label,
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div
      className="relative hidden sm:flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[var(--sq-accent-border)] bg-[var(--sq-surface-soft)] overflow-hidden"
      aria-hidden="true"
    >
      <div className="sq-cinema-grid absolute inset-0 opacity-80" />
      <svg viewBox="0 0 80 80" fill="none" className="h-full w-full">
        <circle
          cx="40"
          cy="40"
          r="30"
          stroke="var(--sq-accent)"
          strokeWidth="0.9"
          strokeDasharray="3 5"
          className="sq-decor-spin origin-center"
          opacity="0.7"
        />
        <circle cx="40" cy="40" r="19" stroke="var(--sq-accent-2)" strokeWidth="0.9" opacity="0.65" />
        <circle cx="62" cy="24" r="2.6" fill="var(--sq-accent-2)" />
        <circle cx="19" cy="54" r="2.4" fill="var(--sq-accent)" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {typeof count === 'number' && count > 0 ? (
          <>
            <span className="font-mono tabular-nums text-sm font-extrabold text-[var(--sq-text-strong)] leading-none">
              {count}
            </span>
            {label ? (
              <span className="text-[9px] font-medium text-[var(--sq-accent)] mt-0.5">
                {label}
              </span>
            ) : null}
          </>
        ) : (
          <Users className="h-5 w-5 text-[var(--sq-accent)]" />
        )}
      </div>
    </div>
  );
}
