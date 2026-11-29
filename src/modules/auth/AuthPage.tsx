import { ArrowLeft, Compass } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { DigitalTokenCard3D } from '../../components/CinematicVisuals';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getRoleDashboardPath } from '../../lib/roleAccess';
import { HeroIndianDecorations } from '../landing/IndianDecorations';
import { LandingHeaderControls } from '../landing/LandingControls';
import { AuthCard } from './AuthCard';

export function AuthPage() {
  const { isAuthenticated, isLoading, role } = useAuth();
  const { t } = useLanguage();

  if (!isLoading && isAuthenticated && role) {
    return <Navigate to={getRoleDashboardPath(role)} replace />;
  }

  return (
    <div className="min-h-dvh flex flex-col text-[var(--sq-text-strong)] relative overflow-hidden">
      <HeroIndianDecorations />

      {/* Clean 3-Zone Translucent Obsidian Header */}
      <header className="sq-nav-bar sticky top-0 z-30 h-16 backdrop-blur-xl border-b">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-[var(--sq-nav-text)] whitespace-nowrap shrink-0"
          >
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[image:var(--sq-btn-gold-bg)] text-sm font-extrabold text-[var(--sq-btn-gold-text)]"
              aria-hidden="true"
            >
              Q
            </span>
            <span>SmartQ 2.0</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[var(--sq-nav-muted)]">
            <Link
              to="/"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('auth.page.overview')}
            </Link>
            <Link
              to="/explore"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('auth.exploreBhopal')}
            </Link>
            <Link
              to="/health"
              className="hover:text-[var(--sq-nav-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('auth.systemHealth')}
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <LandingHeaderControls variant="navbar" />
            <Link
              to="/explore"
              className="sq-btn-gold hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('landing.footer.exploreServices')}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-7">
            <div className="space-y-3">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('auth.page.backHome')}</span>
              </Link>
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.05] [text-wrap:balance]">
                <span className="sq-headline-accent">{t('landing.hero.headline')}</span>
              </h1>
              <p className="text-sm sm:text-base text-[var(--sq-text-muted)] leading-relaxed">
                {t('auth.page.subtitle')}
              </p>
            </div>

            {/* 3D Glassmorphism Access Pass replacing decorative illustration */}
            <div className="hidden lg:block max-w-[385px]">
              <DigitalTokenCard3D mode="auth" />
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="sq-lavender-aura -inset-6 opacity-45" />
            <div className="relative z-10">
              <AuthCard />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
