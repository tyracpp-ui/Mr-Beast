import {
  ArrowLeft,
  ArrowRight,
  Building2,
  FlaskConical,
  Lock,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchDemoAvailability,
  type DemoAvailabilityStatus,
  type DemoRoleKey,
} from '../../lib/demo';
import type { TranslationKey } from '../../lib/i18n';
import { getRoleDashboardPath, isRouteAllowedForRole } from '../../lib/roleAccess';
import { profileService, type PublicSignupRole } from '../../services';

export type AuthMode = 'signin' | 'signup' | 'demo';

interface LocationState {
  from?: {
    pathname?: string;
  };
}

const PUBLIC_ROLE_OPTIONS: Array<{
  value: PublicSignupRole;
  labelKey: TranslationKey;
  descKey: TranslationKey;
}> = [
  {
    value: 'customer',
    labelKey: 'auth.roleCustomer',
    descKey: 'auth.roleCustomerDesc',
  },
  {
    value: 'business_owner',
    labelKey: 'auth.roleOwner',
    descKey: 'auth.roleOwnerDesc',
  },
];

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export interface AuthCardProps {
  mode?: AuthMode;
  onModeChange?: (nextMode: AuthMode) => void;
  compact?: boolean;
}

export function AuthCard({
  mode: controlledMode,
  onModeChange,
  compact = false,
}: AuthCardProps) {
  const {
    isAuthenticated,
    isDemoSession,
    isSupabaseReady,
    user,
    profile,
    signIn,
    signInDemo,
    signUp,
    signOut,
  } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const redirectTarget = (location.state as LocationState | null)?.from?.pathname || null;

  const [internalMode, setInternalMode] = useState<AuthMode>(controlledMode ?? 'signin');
  const mode = controlledMode ?? internalMode;

  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<PublicSignupRole>('customer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [demoStatus, setDemoStatus] = useState<DemoAvailabilityStatus | null>(null);
  const [isLoadingDemoStatus, setIsLoadingDemoStatus] = useState(false);
  const [activeDemoRoleLoading, setActiveDemoRoleLoading] = useState<DemoRoleKey | null>(null);
  const [showAdminPasscodeInput, setShowAdminPasscodeInput] = useState(false);
  const [adminPasscode, setAdminPasscode] = useState('');

  useEffect(() => {
    if (controlledMode) {
      setInternalMode(controlledMode);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [controlledMode]);

  useEffect(() => {
    if (mode !== 'demo') return;
    let active = true;
    setIsLoadingDemoStatus(true);
    fetchDemoAvailability().then((status) => {
      if (!active) return;
      setDemoStatus(status);
      setIsLoadingDemoStatus(false);
    });
    return () => {
      active = false;
    };
  }, [mode]);

  const handleModeChange = (nextMode: AuthMode) => {
    setInternalMode(nextMode);
    onModeChange?.(nextMode);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const validateForm = (): string | null => {
    if (!isValidEmail(email)) {
      return t('auth.errInvalidEmail');
    }
    if (password.length < 6) {
      return t('auth.errShortPassword');
    }
    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        return t('auth.errShortName');
      }
      if (role !== 'customer' && role !== 'business_owner') {
        return t('auth.errInvalidRole');
      }
      if (password !== confirmPassword) {
        return t('auth.errPasswordMismatch');
      }
    }
    return null;
  };

  const resolveWorkspacePath = (userRole?: string | null): string => {
    if (userRole === 'staff') return '/staff';
    if (userRole === 'admin') return '/admin/businesses';
    if (userRole === 'business_owner') return '/business/queue';
    if (userRole === 'customer') return '/tokens';
    return '/account';
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const validationError = validateForm();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);

    if (mode === 'signin') {
      const result = await signIn(email, password);

      if (result.error) {
        setIsSubmitting(false);
        setErrorMessage(result.error);
        return;
      }

      let target = '/account';
      const signedInUserId = result.data?.user?.id;
      if (signedInUserId) {
        const profileRes = await profileService.getProfileById(signedInUserId);
        const signedInRole = profileRes.data?.role ?? null;
        target =
          redirectTarget && isRouteAllowedForRole(redirectTarget, signedInRole)
            ? redirectTarget
            : getRoleDashboardPath(signedInRole);
      }

      setIsSubmitting(false);
      navigate(target, { replace: true });
      return;
    }

    const result = await signUp({
      email,
      password,
      fullName: fullName.trim(),
      role,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error);
      return;
    }

    if (result.data?.session) {
      navigate(role === 'business_owner' ? '/business/setup' : '/tokens', { replace: true });
      return;
    }

    setSuccessMessage(t('auth.signupSuccessConfirm'));
    setPassword('');
    setConfirmPassword('');
  };

  const handleDemoRoleLogin = async (demoRole: DemoRoleKey) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (demoRole === 'admin' && !adminPasscode.trim()) {
      setErrorMessage(t('auth.errAdminPasscodeRequired'));
      return;
    }

    setActiveDemoRoleLoading(demoRole);
    const result = await signInDemo({
      role: demoRole,
      adminPasscode: demoRole === 'admin' ? adminPasscode.trim() : undefined,
    });
    setActiveDemoRoleLoading(null);

    if (result.error) {
      setErrorMessage(result.error);
      if (demoRole === 'admin') {
        setAdminPasscode('');
      }
      return;
    }

    const demoUserId = result.data?.user?.id;
    let verifiedDemoRole = demoRole;
    if (demoUserId) {
      const profileRes = await profileService.getProfileById(demoUserId);
      if (profileRes.data?.role && profileRes.data.role !== 'staff') {
        verifiedDemoRole = profileRes.data.role;
      }
    }
    navigate(getRoleDashboardPath(verifiedDemoRole), { replace: true });
  };

  const handleSignOutClick = async () => {
    setIsSubmitting(true);
    await signOut();
    setIsSubmitting(false);
    handleModeChange('signin');
  };

  const workspacePath = resolveWorkspacePath(profile?.role);
  const memberName = profile?.full_name || profile?.email || user?.email || t('auth.memberFallback');

  return (
    <div
      className={`sq-obsidian-panel rounded-3xl ${
        compact ? 'p-5 sm:p-7' : 'p-6 sm:p-8'
      } space-y-5`}
    >
      {!isSupabaseReady ? (
        <StatusSurface
          tone="warning"
          title={t('auth.supabaseNotReadyTitle')}
          description={t('auth.supabaseNotReadyDesc')}
          action={
            <Link
              to="/health"
              className="sq-btn-secondary inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {t('auth.systemHealth')}
            </Link>
          }
        />
      ) : null}

      {isAuthenticated ? (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--sq-accent)]">
              {isDemoSession ? t('auth.activeDemoSession') : t('auth.signedInLabel')}
            </p>
            <h2 className="text-xl font-bold tracking-tight text-[var(--sq-text-strong)]">
              {t('auth.welcomeBack', { name: memberName })}
            </h2>
            <p className="text-sm text-[var(--sq-text-muted)]">
              {t('auth.accountRole')}{' '}
              <span className="font-medium text-[var(--sq-text-strong)]">
                {profile?.role ?? 'active'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              to={workspacePath}
              className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <span>
                {profile?.role === 'staff'
                  ? t('auth.openStaffWorkspace')
                  : t('auth.openWorkspace')}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {profile?.role === 'customer' ? (
              <Link
                to="/explore"
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                {t('auth.exploreBhopal')}
              </Link>
            ) : null}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSignOutClick()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface-hover)] hover:text-[var(--sq-text-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{isDemoSession ? t('auth.exitDemo') : t('auth.signOut')}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Clean Segmented Auth Mode Switch */}
          <div
            className="sq-theme-segment grid grid-cols-3 gap-1 rounded-xl p-1 border border-[var(--sq-border-subtle)]"
            role="tablist"
            aria-label={t('auth.modeAria')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => handleModeChange('signin')}
              className={`min-h-[42px] rounded-lg px-2 py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                mode === 'signin'
                  ? 'sq-theme-segment-active'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              {t('auth.tabSignIn')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => handleModeChange('signup')}
              className={`min-h-[42px] rounded-lg px-2 py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                mode === 'signup'
                  ? 'sq-theme-segment-active'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              {t('auth.tabSignUp')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'demo'}
              onClick={() => handleModeChange('demo')}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg px-2 py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                mode === 'demo'
                  ? 'sq-theme-segment-active text-[var(--sq-accent)]'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('auth.tabDemo')}</span>
            </button>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] px-4 py-3 text-sm text-[var(--sq-danger-text)]"
            >
              {errorMessage}
            </div>
          ) : null}

          {successMessage ? (
            <div
              role="status"
              className="rounded-xl border border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] px-4 py-3 text-sm text-[var(--sq-success-text)]"
            >
              {successMessage}
            </div>
          ) : null}

          {mode === 'demo' ? (
            <div className="space-y-4">
              <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
                {t('auth.demoIntro')}
              </p>

              {isLoadingDemoStatus ? (
                <div className="space-y-2.5" role="status" aria-live="polite">
                  <div className="h-16 rounded-xl bg-[var(--sq-surface-muted)] animate-pulse" />
                  <div className="h-16 rounded-xl bg-[var(--sq-surface-muted)] animate-pulse" />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {/* Customer Demo */}
                  <div className="sq-pastel-lavender rounded-2xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--sq-surface)] text-[var(--sq-accent-2)] border border-[var(--sq-accent-2-border)]">
                        <User className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                          {t('auth.demoCustomerTitle')}
                        </p>
                        <p className="text-xs text-[var(--sq-text-muted)]">
                          {t('auth.demoCustomerDesc')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={
                        !isSupabaseReady ||
                        !demoStatus?.customerReady ||
                        activeDemoRoleLoading !== null
                      }
                      onClick={() => void handleDemoRoleLogin('customer')}
                      className="sq-btn-primary inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {activeDemoRoleLoading === 'customer'
                        ? t('auth.signingIn')
                        : demoStatus?.customerReady
                          ? t('auth.demoCustomerCta')
                          : t('auth.demoSetupRequired')}
                    </button>
                  </div>

                  {/* Shop Owner Demo */}
                  <div className="sq-pastel-teal rounded-2xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--sq-surface)] text-[var(--sq-accent)] border border-[var(--sq-accent-border)]">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                          {t('auth.demoOwnerTitle')}
                        </p>
                        <p className="text-xs text-[var(--sq-text-muted)]">
                          {t('auth.demoOwnerDesc')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={
                        !isSupabaseReady ||
                        !demoStatus?.ownerReady ||
                        activeDemoRoleLoading !== null
                      }
                      onClick={() => void handleDemoRoleLogin('business_owner')}
                      className="sq-btn-primary inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {activeDemoRoleLoading === 'business_owner'
                        ? t('auth.signingIn')
                        : demoStatus?.ownerReady
                          ? t('auth.demoOwnerCta')
                          : t('auth.demoSetupRequired')}
                    </button>
                  </div>

                  {/* Restricted Admin Demo */}
                  <div className="rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] p-3.5 space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--sq-warn-icon-bg)] text-[var(--sq-warn-text)] border border-[var(--sq-warn-border)]">
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                              {t('auth.demoAdminTitle')}
                            </p>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sq-warn-text)]">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              {t('auth.demoAdminPasscodeBadge')}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--sq-text-muted)]">
                            {t('auth.demoAdminDesc')}
                          </p>
                        </div>
                      </div>

                      {!showAdminPasscodeInput ? (
                        <button
                          type="button"
                          disabled={!isSupabaseReady || !demoStatus?.adminReady}
                          onClick={() => {
                            setShowAdminPasscodeInput(true);
                            setErrorMessage(null);
                          }}
                          className="sq-btn-secondary inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {demoStatus?.adminReady
                            ? t('auth.demoAdminUnlock')
                            : t('auth.demoAdminDisabled')}
                        </button>
                      ) : null}
                    </div>

                    {showAdminPasscodeInput && demoStatus?.adminReady ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleDemoRoleLogin('admin');
                        }}
                        className="flex flex-col gap-2 sm:flex-row pt-2 border-t border-[var(--sq-warn-border)]"
                      >
                        <label htmlFor="sq-demo-admin-passcode" className="sr-only">
                          {t('auth.demoAdminPasscodeLabel')}
                        </label>
                        <input
                          id="sq-demo-admin-passcode"
                          type="password"
                          autoComplete="off"
                          value={adminPasscode}
                          onChange={(e) => setAdminPasscode(e.target.value)}
                          disabled={activeDemoRoleLoading !== null}
                          placeholder={t('auth.demoAdminPasscodePlaceholder')}
                          className="sq-input flex-1 min-h-[42px] px-3.5 py-2 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={activeDemoRoleLoading !== null}
                          className="sq-btn-primary inline-flex min-h-[42px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {activeDemoRoleLoading === 'admin'
                            ? t('auth.demoAdminVerifying')
                            : t('auth.demoAdminVerifyCta')}
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              )}

              <div className="pt-1 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => handleModeChange('signin')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('auth.backToSignIn')}</span>
                </button>
                <span className="text-[var(--sq-text-subtle)]">{t('auth.protectedByRls')}</span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' ? (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="sq-auth-full-name"
                      className="block text-xs font-semibold text-[var(--sq-text)]"
                    >
                      {t('auth.fullNameLabel')}
                    </label>
                    <input
                      id="sq-auth-full-name"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={isSubmitting || !isSupabaseReady}
                      placeholder={t('auth.fullNamePlaceholder')}
                      className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm disabled:opacity-60"
                    />
                  </div>

                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-semibold text-[var(--sq-text)]">
                      {t('auth.accountRoleLabel')}
                    </legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {PUBLIC_ROLE_OPTIONS.map((option) => {
                        const selected = role === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            disabled={isSubmitting || !isSupabaseReady}
                            onClick={() => setRole(option.value)}
                            aria-pressed={selected}
                            className={`text-left min-h-[44px] rounded-xl border p-3 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] disabled:opacity-60 cursor-pointer ${
                              selected
                                ? 'border-[var(--sq-accent)] bg-[var(--sq-accent-soft)] ring-1 ring-[var(--sq-accent-border)]'
                                : 'border-[var(--sq-border)] bg-[var(--sq-surface)] hover:border-[var(--sq-border-strong)]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[var(--sq-text-strong)]">
                              {t(option.labelKey)}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--sq-text-muted)]">
                              {t(option.descKey)}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="sq-auth-email"
                  className="block text-xs font-semibold text-[var(--sq-text)]"
                >
                  {t('auth.emailLabel')}
                </label>
                <input
                  id="sq-auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isSubmitting || !isSupabaseReady}
                  placeholder={t('auth.emailPlaceholder')}
                  className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm disabled:opacity-60"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="sq-auth-password"
                  className="block text-xs font-semibold text-[var(--sq-text)]"
                >
                  {t('auth.passwordLabel')}
                </label>
                <input
                  id="sq-auth-password"
                  name="password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isSubmitting || !isSupabaseReady}
                  placeholder={t('auth.passwordPlaceholder')}
                  className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm disabled:opacity-60"
                />
              </div>

              {mode === 'signup' ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="sq-auth-confirm-password"
                    className="block text-xs font-semibold text-[var(--sq-text)]"
                  >
                    {t('auth.confirmPasswordLabel')}
                  </label>
                  <input
                    id="sq-auth-confirm-password"
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={isSubmitting || !isSupabaseReady}
                    placeholder={t('auth.confirmPasswordPlaceholder')}
                    className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm disabled:opacity-60"
                  />
                </div>
              ) : null}

              <button
                type="submit"
                disabled={isSubmitting || !isSupabaseReady}
                className="sq-btn-primary w-full min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting
                  ? mode === 'signin'
                    ? t('auth.signingIn')
                    : t('auth.creatingAccount')
                  : mode === 'signin'
                    ? t('auth.tabSignIn')
                    : t('auth.tabSignUp')}
              </button>

              {mode === 'signin' ? (
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text-muted)]">
                  <button
                    type="button"
                    onClick={() => handleModeChange('signup')}
                    className="font-semibold text-[var(--sq-text)] hover:text-[var(--sq-accent)] transition-colors cursor-pointer"
                  >
                    {t('auth.newToSmartQ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange('demo')}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--sq-accent)] hover:text-[var(--sq-accent-hover)] transition-colors cursor-pointer"
                  >
                    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('auth.tabDemo')}</span>
                  </button>
                </div>
              ) : null}
            </form>
          )}
        </>
      )}
    </div>
  );
}
