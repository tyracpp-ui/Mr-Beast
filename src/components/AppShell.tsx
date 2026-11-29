import {
  Activity,
  Bell,
  Building2,
  Compass,
  FlaskConical,
  Headphones,
  History,
  Home,
  Languages,
  LogIn,
  LogOut,
  Menu,
  Shield,
  ShoppingBag,
  Ticket,
  UserCircle,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotifications } from '../contexts/NotificationContext';
import type { TranslationKey } from '../lib/i18n';
import { isSupabaseConfigured } from '../lib/supabase';
import { LandingHeaderControls } from '../modules/landing/LandingControls';
import { NotificationBell } from './NotificationBell';
import { VoiceAssistantWidget } from './VoiceAssistantWidget';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  section: 'Discover' | 'Modules' | 'Platform';
  icon: typeof Activity;
  end?: boolean;
}

const SECTION_LABEL_KEYS: Record<NavItem['section'], TranslationKey> = {
  Discover: 'nav.discover',
  Modules: 'nav.modules',
  Platform: 'nav.platform',
};

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isExitingDemo, setIsExitingDemo] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isDemoSession, profile, user, signOut } = useAuth();
  const { language, toggleLanguage, t } = useLanguage();
  const { unreadCount } = useNotifications();

  const handleExitDemo = async () => {
    setIsExitingDemo(true);
    await signOut();
    setIsExitingDemo(false);
    navigate('/auth', { replace: true });
  };

  const role = isAuthenticated ? profile?.role ?? null : null;
  const isCustomerOrGuest = !isAuthenticated || role === 'customer';
  const brandTarget =
    role === 'business_owner'
      ? '/business/queue'
      : role === 'admin'
        ? '/admin/businesses'
        : role === 'staff'
          ? '/staff'
          : '/';

  const accountNavItem: NavItem = isAuthenticated
    ? { to: '/account', labelKey: 'nav.account', section: 'Platform', icon: UserCircle }
    : { to: '/auth', labelKey: 'nav.signIn', section: 'Platform', icon: LogIn };
  const notificationsNavItem: NavItem = {
    to: '/notifications',
    labelKey: 'nav.notifications',
    section: 'Platform',
    icon: Bell,
  };
  const healthNavItem: NavItem = {
    to: '/health',
    labelKey: 'nav.health',
    section: 'Platform',
    icon: Activity,
  };

  const allNavItems: NavItem[] = (() => {
    if (!isAuthenticated) {
      return [
        { to: '/', labelKey: 'nav.home', section: 'Discover', icon: Home, end: true },
        { to: '/explore', labelKey: 'nav.explore', section: 'Discover', icon: Compass },
        healthNavItem,
        accountNavItem,
      ];
    }

    switch (role) {
      case 'customer':
        return [
          { to: '/', labelKey: 'nav.home', section: 'Discover', icon: Home, end: true },
          { to: '/explore', labelKey: 'nav.explore', section: 'Discover', icon: Compass },
          { to: '/tokens', labelKey: 'nav.myTokens', section: 'Modules', icon: Ticket },
          { to: '/orders', labelKey: 'nav.myOrders', section: 'Modules', icon: ShoppingBag },
          { to: '/history', labelKey: 'nav.myHistory', section: 'Modules', icon: History },
          notificationsNavItem,
          healthNavItem,
          accountNavItem,
        ];
      case 'business_owner':
        return [
          { to: '/business', labelKey: 'nav.business', section: 'Modules', icon: Building2 },
          notificationsNavItem,
          healthNavItem,
          accountNavItem,
        ];
      case 'admin':
        return [
          { to: '/admin', labelKey: 'nav.admin', section: 'Modules', icon: Shield },
          notificationsNavItem,
          healthNavItem,
          accountNavItem,
        ];
      case 'staff':
        return [
          { to: '/staff', labelKey: 'nav.staff', section: 'Modules', icon: Headphones },
          notificationsNavItem,
          healthNavItem,
          accountNavItem,
        ];
      default:
        return [notificationsNavItem, healthNavItem, accountNavItem];
    }
  })();

  const navSections: Array<NavItem['section']> = (
    ['Discover', 'Modules', 'Platform'] as const
  ).filter((section) => allNavItems.some((item) => item.section === section));

  const mobileBottomTabs = (() => {
    if (!isAuthenticated) {
      return [
        { to: '/', label: t('nav.home'), icon: Home, end: true },
        { to: '/explore', label: t('nav.explore'), icon: Compass, end: false },
        { to: '/auth', label: t('nav.signIn'), icon: LogIn, end: false },
      ];
    }

    switch (role) {
      case 'customer':
        return [
          { to: '/', label: t('nav.home'), icon: Home, end: true },
          { to: '/explore', label: t('nav.explore'), icon: Compass, end: false },
          { to: '/tokens', label: t('nav.myTokens'), icon: Ticket, end: false },
          { to: '/account', label: t('nav.account'), icon: UserCircle, end: false },
        ];
      case 'business_owner':
        return [
          { to: '/business/queue', label: t('nav.business'), icon: Building2, end: false },
          { to: '/notifications', label: t('nav.notifications'), icon: Bell, end: false },
          { to: '/account', label: t('nav.account'), icon: UserCircle, end: false },
        ];
      case 'admin':
        return [
          { to: '/admin/businesses', label: t('nav.admin'), icon: Shield, end: false },
          { to: '/notifications', label: t('nav.notifications'), icon: Bell, end: false },
          { to: '/account', label: t('nav.account'), icon: UserCircle, end: false },
        ];
      case 'staff':
        return [
          { to: '/staff', label: t('nav.staff'), icon: Headphones, end: false },
          { to: '/account', label: t('nav.account'), icon: UserCircle, end: false },
          { to: '/health', label: t('nav.health'), icon: Activity, end: false },
        ];
      default:
        return [
          { to: '/account', label: t('nav.account'), icon: UserCircle, end: false },
          { to: '/health', label: t('nav.health'), icon: Activity, end: false },
        ];
    }
  })();

  const getActiveBreadcrumbLabel = (): string => {
    if (location.pathname.startsWith('/staff')) {
      return 'Staff / Operator Workspace';
    }
    if (
      location.pathname.startsWith('/shop/') ||
      location.pathname.startsWith('/business-profile/')
    ) {
      return 'Business Profile';
    }
    if (location.pathname.startsWith('/live/')) {
      return t('liveDisplay.title');
    }
    if (location.pathname.startsWith('/tokens')) {
      return t('nav.myTokens');
    }
    if (location.pathname.startsWith('/orders')) {
      return t('nav.myOrders');
    }
    if (location.pathname.startsWith('/history')) {
      return t('nav.myHistory');
    }
    if (location.pathname.startsWith('/notifications')) {
      return t('nav.notifications');
    }
    if (location.pathname.startsWith('/business/orders')) {
      return 'Orders & Product Catalogue';
    }
    if (location.pathname.startsWith('/business/setup')) {
      return 'Business Setup';
    }
    if (location.pathname.startsWith('/business/qr')) {
      return 'Shop QR & Poster';
    }
    if (location.pathname.startsWith('/business/queue') || location.pathname === '/business') {
      return 'Live Queue Console';
    }
    if (location.pathname.startsWith('/admin/import')) {
      return 'Admin Bulk Importer';
    }
    if (location.pathname.startsWith('/admin/analytics')) {
      return 'Admin Audit & Coverage';
    }
    if (location.pathname.startsWith('/admin/businesses') || location.pathname === '/admin') {
      return 'Admin Verification Queue';
    }
    const matched = allNavItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    );
    return matched ? t(matched.labelKey) : 'SmartQ 2.0';
  };

  const activeBreadcrumb = getActiveBreadcrumbLabel();
  const isFramelessPublicRoute =
    location.pathname === '/' || location.pathname === '/auth';

  if (isFramelessPublicRoute) {
    return (
      <div className="min-h-dvh print:bg-white text-[var(--sq-text-strong)] flex flex-col overflow-x-clip">
        {isDemoSession ? (
          <div
            role="status"
            className="print:hidden bg-[var(--sq-warn-bg)] border-b border-[var(--sq-warn-border)] px-4 sm:px-6 md:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-warn-text)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-semibold">Demo Sandbox Mode</span>
              <span className="opacity-85 truncate">
                · Signed in as {profile?.full_name || profile?.email || user?.email} (
                {profile?.role ?? 'demo'})
              </span>
            </div>
            <button
              type="button"
              disabled={isExitingDemo}
              onClick={() => void handleExitDemo()}
              className="sq-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isExitingDemo ? 'Exiting...' : 'Exit Demo / Normal Sign In'}</span>
            </button>
          </div>
        ) : null}

        <div className="flex-1 min-w-0">{children}</div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh print:bg-white text-[var(--sq-text-strong)] flex flex-col md:flex-row overflow-x-clip">
      {/* Desktop Emerald Luxe Sidebar */}
      <aside className="hidden md:flex print:hidden md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[var(--sq-border)] bg-[var(--sq-surface)]">
        <div className="h-16 flex items-center px-5 border-b border-[var(--sq-nav-border)] bg-[var(--sq-nav-bg)] text-[var(--sq-nav-text)]">
          <Link
            to={brandTarget}
            className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-[var(--sq-nav-text)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] rounded-full"
          >
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[image:var(--sq-btn-gold-bg)] text-sm font-extrabold text-[var(--sq-btn-gold-text)]"
              aria-hidden="true"
            >
              Q
            </span>
            <span>SmartQ 2.0</span>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-5 overflow-y-auto" aria-label="Main navigation">
          {navSections.map((group) => (
            <div key={group} className="space-y-1">
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--sq-text-subtle)]">
                {t(SECTION_LABEL_KEYS[group])}
              </p>
              {allNavItems
                .filter((item) => item.section === group)
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] ${
                          isActive
                            ? 'bg-[var(--sq-nav-active-bg)] text-[var(--sq-nav-active-text)] border border-[var(--sq-accent-border)]'
                            : 'text-[var(--sq-text)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)] border border-transparent'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-[var(--sq-gold)]' : 'text-[var(--sq-text-subtle)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate flex-1">{t(item.labelKey)}</span>
                          {item.to === '/notifications' && unreadCount > 0 ? (
                            <span className="ml-auto rounded-full bg-[var(--sq-gold)] text-[#102e2a] px-2 py-0.5 text-[11px] font-bold">
                              {unreadCount > 99 ? '99+' : unreadCount}
                            </span>
                          ) : null}
                        </>
                      )}
                    </NavLink>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="px-5 py-4 border-t border-[var(--sq-border)] text-xs text-[var(--sq-text-muted)] bg-[var(--sq-sage)]/55">
          {isAuthenticated ? (
            <div className="space-y-0.5 min-w-0">
              <p className="font-semibold text-[var(--sq-text-strong)] truncate">
                {profile?.full_name || user?.email || 'Signed in'}
              </p>
              <p className="text-[var(--sq-text-subtle)] truncate">
                Role: {profile?.role ?? 'pending profile'}
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--sq-text-strong)]">Backend: Supabase</p>
              <p className="text-[var(--sq-text-subtle)]">
                {isSupabaseConfigured ? 'Client configured' : 'Supabase not connected yet'}
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Compact Deep Emerald Top Header (56px) */}
      <header className="md:hidden print:hidden sticky top-0 z-30 h-14 sq-nav-bar backdrop-blur-lg border-b px-3.5 flex items-center justify-between gap-2">
        <Link
          to={brandTarget}
          className="inline-flex items-center gap-2 text-sm font-extrabold tracking-tight text-[var(--sq-nav-text)] whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[image:var(--sq-btn-gold-bg)] text-xs font-extrabold text-[var(--sq-btn-gold-text)]"
            aria-hidden="true"
          >
            Q
          </span>
          <span>SmartQ 2.0</span>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          <NotificationBell variant="mobile" />

          <button
            type="button"
            onClick={toggleLanguage}
            aria-label={t('nav.languageToggleAria')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-[var(--sq-nav-text)] hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Languages className="h-4 w-4 text-[var(--sq-gold)] shrink-0" aria-hidden="true" />
            <span>{language === 'en' ? 'हिंदी' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--sq-nav-text)] hover:bg-white/12 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-gold)] shrink-0 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Secondary Drawer */}
      {mobileMenuOpen ? (
        <div className="md:hidden print:hidden border-b border-[var(--sq-border)] bg-[var(--sq-surface)] px-4 py-3 shadow-lg space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--sq-border)]">
            <span className="text-xs font-semibold text-[var(--sq-text-subtle)]">
              Theme &amp; Language
            </span>
            <LandingHeaderControls variant="surface" />
          </div>
          <nav className="space-y-1.5" aria-label="Secondary mobile navigation">
            {allNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--sq-nav-active-bg)] text-[var(--sq-nav-active-text)] border border-[var(--sq-accent-border)]'
                        : 'text-[var(--sq-text)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)] border border-transparent'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-[var(--sq-gold)]' : 'text-[var(--sq-text-subtle)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="flex-1">{t(item.labelKey)}</span>
                      {item.to === '/notifications' && unreadCount > 0 ? (
                        <span className="rounded-full bg-[var(--sq-gold)] text-[#102e2a] px-2 py-0.5 text-[11px] font-bold">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      ) : null}

      {/* Main Workspace Column */}
      <div className="flex-1 flex flex-col md:pl-64 print:pl-0 min-w-0">
        {/* Desktop Deep Emerald Breadcrumb Top Bar */}
        <header className="hidden md:flex print:hidden sticky top-0 z-20 h-16 items-center justify-between gap-6 px-8 sq-nav-bar backdrop-blur-xl border-b">
          <div className="flex items-center gap-2 text-sm text-[var(--sq-nav-muted)] min-w-0">
            <span className="whitespace-nowrap shrink-0">SmartQ 2.0</span>
            <span aria-hidden="true" className="opacity-45">/</span>
            <span className="font-semibold text-[var(--sq-nav-text)] truncate">
              {activeBreadcrumb}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <NotificationBell variant="desktop" />
            <LandingHeaderControls variant="navbar" />

            {isAuthenticated ? (
              <Link
                to="/account"
                className="inline-flex min-h-[40px] items-center rounded-xl px-3 text-xs font-semibold text-[var(--sq-nav-text)] hover:bg-white/12 transition-colors whitespace-nowrap shrink-0"
              >
                {profile?.email || user?.email}
                {profile?.role ? ` · ${profile.role}` : ''}
              </Link>
            ) : (
              <Link
                to="/auth"
                className="sq-btn-gold inline-flex min-h-[40px] items-center justify-center rounded-full px-4 text-xs font-bold whitespace-nowrap shrink-0"
              >
                {t('nav.signIn')}
              </Link>
            )}
          </div>
        </header>

        {/* Demo Sandbox Session Banner */}
        {isDemoSession ? (
          <div
            role="status"
            className="print:hidden bg-[var(--sq-warn-bg)] border-b border-[var(--sq-warn-border)] px-4 sm:px-6 md:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-warn-text)]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-semibold">Demo Sandbox Mode</span>
              <span className="opacity-85 truncate">
                · Signed in as {profile?.full_name || profile?.email || user?.email} (
                {profile?.role ?? 'demo'})
              </span>
            </div>
            <button
              type="button"
              disabled={isExitingDemo}
              onClick={() => void handleExitDemo()}
              className="sq-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isExitingDemo ? 'Exiting...' : 'Exit Demo / Normal Sign In'}</span>
            </button>
          </div>
        ) : null}

        {/* Generous mobile bottom clearance (pb-36) prevents overlap with Bottom Nav + Floating Voice CTA */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-5 pb-36 sm:px-6 md:px-8 md:pt-8 md:pb-24 print:max-w-none print:p-0 min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile-First Thumb-Zone Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Bottom navigation"
        className="md:hidden print:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[var(--sq-surface-elevated)] backdrop-blur-xl border-t border-[var(--sq-border)] shadow-[0_-8px_24px_-12px_rgba(16,46,42,0.16)]"
      >
        <div
          className={`grid h-full max-w-lg mx-auto px-1 ${
            mobileBottomTabs.length === 2
              ? 'grid-cols-2'
              : mobileBottomTabs.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-4'
          }`}
        >
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center min-h-[48px] text-[11px] font-medium transition-colors whitespace-nowrap rounded-xl my-1 ${
                    isActive
                      ? 'text-[var(--sq-nav-active-text)] font-semibold bg-[var(--sq-nav-active-bg)]'
                      : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-accent)]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-5 w-5 shrink-0 ${
                        isActive ? 'text-[var(--sq-gold)]' : 'text-[var(--sq-text-subtle)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="mt-0.5 truncate max-w-full px-1">{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Global SmartQ Voice Assistant Floating Drawer (customer/public discovery only) */}
      {isCustomerOrGuest ? <VoiceAssistantWidget /> : null}
    </div>
  );
}
