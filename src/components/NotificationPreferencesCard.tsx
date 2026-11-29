import {
  Bell,
  BellOff,
  CheckCircle2,
  Send,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotifications } from '../contexts/NotificationContext';
import {
  getExistingBrowserPushSubscription,
  getPushCapabilities,
  subscribeBrowserPush,
  triggerServerTestPush,
  unsubscribeBrowserPush,
  type BrowserPushCapabilities,
} from '../lib/push';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  notificationService,
  type SavePreferencesInput,
} from '../services';

export function NotificationPreferencesCard() {
  const { session } = useAuth();
  const { t } = useLanguage();
  const {
    preferences,
    isLoadingPreferences,
    isSavingPreferences,
    tableUnavailable,
    pushServerConfig,
    updatePreferences,
    refreshPushConfig,
  } = useNotifications();

  const [draft, setDraft] = useState<SavePreferencesInput>({
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  });
  const [capabilities, setCapabilities] = useState<BrowserPushCapabilities>(() =>
    getPushCapabilities()
  );
  const [hasBrowserSubscription, setHasBrowserSubscription] = useState(false);
  const [savedDevicesCount, setSavedDevicesCount] = useState(0);
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!preferences) return;
    setDraft({
      queue_updates: preferences.queue_updates,
      eta_alerts: preferences.eta_alerts,
      order_updates: preferences.order_updates,
      promotional_updates: preferences.promotional_updates,
      push_enabled: preferences.push_enabled,
    });
  }, [preferences]);

  const syncDevicePushState = useCallback(async () => {
    setCapabilities(getPushCapabilities());
    const [existingBrowser, savedSubs] = await Promise.all([
      getExistingBrowserPushSubscription(),
      notificationService.listPushSubscriptions(),
    ]);
    setHasBrowserSubscription(Boolean(existingBrowser.serialized));
    setSavedDevicesCount(savedSubs.data?.subscriptions.length ?? 0);
  }, []);

  useEffect(() => {
    void syncDevicePushState();
  }, [syncDevicePushState]);

  const handleToggleCategory = (key: keyof Omit<SavePreferencesInput, 'push_enabled'>) => {
    setFeedback(null);
    setDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSavePreferences = async () => {
    setFeedback(null);
    const result = await updatePreferences(draft);
    if (!result.ok) {
      setFeedback({
        tone: 'error',
        message: result.error || 'Could not save notification preferences.',
      });
      return;
    }
    setFeedback({ tone: 'success', message: t('pushPrefs.savedToast') });
  };

  const handleEnableBrowserPush = async () => {
    setFeedback(null);
    setIsTogglingPush(true);

    const serverCfg = pushServerConfig ?? (await refreshPushConfig());
    const vapidKey = serverCfg.vapidPublicKey;

    if (!vapidKey) {
      setIsTogglingPush(false);
      setFeedback({
        tone: 'warning',
        message: t('pushPrefs.vapidMissingMsg'),
      });
      return;
    }

    const subResult = await subscribeBrowserPush(vapidKey);
    setCapabilities(getPushCapabilities());

    if (!subResult.subscription) {
      setIsTogglingPush(false);
      setFeedback({
        tone: subResult.permission === 'denied' ? 'warning' : 'error',
        message: subResult.error || 'Unable to enable browser push notifications.',
      });
      return;
    }

    const persistResult = await notificationService.savePushSubscription({
      endpoint: subResult.subscription.endpoint,
      p256dh: subResult.subscription.p256dh,
      auth: subResult.subscription.auth,
      userAgent: subResult.subscription.userAgent,
    });

    if (persistResult.error) {
      setIsTogglingPush(false);
      setFeedback({
        tone: 'warning',
        message: persistResult.error,
      });
      return;
    }

    const nextDraft: SavePreferencesInput = { ...draft, push_enabled: true };
    setDraft(nextDraft);
    await updatePreferences(nextDraft);
    await syncDevicePushState();
    setIsTogglingPush(false);

    setFeedback({
      tone: 'success',
      message: serverCfg.configured
        ? 'Browser push notifications enabled for this device.'
        : 'Device subscription saved. Background Web Push delivery will activate once server push credentials are configured on this deployment.',
    });
  };

  const handleDisableBrowserPush = async () => {
    setFeedback(null);
    setIsTogglingPush(true);

    const unsubResult = await unsubscribeBrowserPush();
    await notificationService.deactivatePushSubscription(unsubResult.unsubscribedEndpoint);

    const nextDraft: SavePreferencesInput = { ...draft, push_enabled: false };
    setDraft(nextDraft);
    await updatePreferences(nextDraft);
    await syncDevicePushState();
    setIsTogglingPush(false);

    setFeedback({
      tone: 'success',
      message: 'Browser push notifications disabled for this device.',
    });
  };

  const handleSendTestPush = async () => {
    setFeedback(null);
    if (!session?.access_token) {
      setFeedback({ tone: 'error', message: 'Please sign in again to send a test push.' });
      return;
    }

    setIsSendingTest(true);
    const result = await triggerServerTestPush(session.access_token);
    setIsSendingTest(false);

    if (result.delivered) {
      setFeedback({
        tone: 'success',
        message: `Test push delivered to ${result.sentCount ?? 1} active browser subscription(s).`,
      });
      return;
    }

    if (result.configured === false) {
      setFeedback({
        tone: 'warning',
        message: result.error || t('pushPrefs.vapidMissingMsg'),
      });
      return;
    }

    setFeedback({
      tone: 'warning',
      message:
        result.error ||
        (result.skippedReason === 'no_active_subscriptions'
          ? 'No active push subscription found in Supabase for your account yet.'
          : 'Push delivery did not reach any subscribed browser.'),
    });
  };

  const preferenceRows: Array<{
    key: keyof Omit<SavePreferencesInput, 'push_enabled'>;
    title: string;
    description: string;
  }> = [
    {
      key: 'queue_updates',
      title: t('pushPrefs.queueTitle'),
      description: t('pushPrefs.queueDesc'),
    },
    {
      key: 'eta_alerts',
      title: t('pushPrefs.etaTitle'),
      description: t('pushPrefs.etaDesc'),
    },
    {
      key: 'order_updates',
      title: t('pushPrefs.orderTitle'),
      description: t('pushPrefs.orderDesc'),
    },
    {
      key: 'promotional_updates',
      title: t('pushPrefs.promoTitle'),
      description: t('pushPrefs.promoDesc'),
    },
  ];

  const isPushSubscribedOnDevice = hasBrowserSubscription && draft.push_enabled;

  return (
    <section id="notifications" className="sq-glass-card overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)] flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
            <span>{t('pushPrefs.title')}</span>
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">{t('pushPrefs.description')}</p>
        </div>

        <Link
          to="/notifications"
          className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          {t('notifications.viewAll')}
        </Link>
      </div>

      <div className="p-5 space-y-6">
        {tableUnavailable ? (
          <div className="rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 text-xs text-[var(--sq-warn-text)] space-y-1">
            <p className="font-bold">{t('notifications.migrationPendingTitle')}</p>
            <p className="leading-relaxed">{t('notifications.migrationPendingDesc')}</p>
          </div>
        ) : null}

        {feedback ? (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-start gap-2 ${
              feedback.tone === 'success'
                ? 'border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] text-[var(--sq-success-text)]'
                : feedback.tone === 'warning'
                  ? 'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)]'
                  : 'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{feedback.message}</span>
          </div>
        ) : null}

        {/* Category Preferences */}
        <div className="divide-y divide-[var(--sq-border-subtle)] border border-[var(--sq-border)] rounded-2xl bg-[var(--sq-surface)] overflow-hidden">
          {preferenceRows.map((row) => {
            const checked = draft[row.key];
            return (
              <div
                key={row.key}
                className="px-4 py-3.5 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--sq-text-strong)]">{row.title}</p>
                  <p className="text-xs text-[var(--sq-text-muted)] mt-0.5 leading-relaxed">
                    {row.description}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={row.title}
                  disabled={isLoadingPreferences || isSavingPreferences}
                  onClick={() => handleToggleCategory(row.key)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] disabled:opacity-50 cursor-pointer ${
                    checked ? 'bg-[var(--sq-accent)]' : 'bg-[var(--sq-border-strong)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      checked ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {/* Non-mutable essential security callout */}
        <div className="sq-sage-panel rounded-xl border px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--sq-text)]">
          <ShieldAlert className="h-4 w-4 text-[var(--sq-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">{t('pushPrefs.securityNotice')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSavePreferences()}
            disabled={isLoadingPreferences || isSavingPreferences}
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {isSavingPreferences ? t('pushPrefs.savingPrefs') : t('pushPrefs.savePrefs')}
          </button>
        </div>

        {/* Browser Push Subscription Section */}
        <div className="pt-4 border-t border-[var(--sq-border-subtle)] space-y-4">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4.5 w-4.5 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
              {t('pushPrefs.browserPushHeading')}
            </h3>
          </div>

          {/* Pre-permission explanation */}
          <div className="sq-glass-subtle p-4 space-y-1.5">
            <p className="text-xs font-bold text-[var(--sq-text-strong)]">
              {t('pushPrefs.explainTitle')}
            </p>
            <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
              {t('pushPrefs.explainDesc')}
            </p>
          </div>

          {/* Honest Status Grid */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="sq-glass-subtle p-3">
              <dt className="text-[var(--sq-text-subtle)] font-medium">
                {t('pushPrefs.statusBrowser')}
              </dt>
              <dd
                className={`mt-1 font-bold ${
                  capabilities.supported
                    ? 'text-[var(--sq-success-text)]'
                    : 'text-[var(--sq-warn-text)]'
                }`}
              >
                {capabilities.supported ? 'Supported' : 'Unsupported'}
              </dd>
            </div>
            <div className="sq-glass-subtle p-3">
              <dt className="text-[var(--sq-text-subtle)] font-medium">
                {t('pushPrefs.statusPermission')}
              </dt>
              <dd className="mt-1 font-bold text-[var(--sq-text-strong)] capitalize">
                {capabilities.permission}
              </dd>
            </div>
            <div className="sq-glass-subtle p-3">
              <dt className="text-[var(--sq-text-subtle)] font-medium">
                {t('pushPrefs.statusDeviceSub')}
              </dt>
              <dd
                className={`mt-1 font-bold ${
                  isPushSubscribedOnDevice
                    ? 'text-[var(--sq-success-text)]'
                    : 'text-[var(--sq-text-muted)]'
                }`}
              >
                {isPushSubscribedOnDevice
                  ? `${t('pushPrefs.subscribed')}${savedDevicesCount > 0 ? ` (${savedDevicesCount})` : ''}`
                  : t('pushPrefs.notSubscribed')}
              </dd>
            </div>
            <div className="sq-glass-subtle p-3">
              <dt className="text-[var(--sq-text-subtle)] font-medium">
                {t('pushPrefs.statusServerPush')}
              </dt>
              <dd
                className={`mt-1 font-bold ${
                  pushServerConfig?.configured
                    ? 'text-[var(--sq-success-text)]'
                    : 'text-[var(--sq-warn-text)]'
                }`}
              >
                {pushServerConfig?.configured
                  ? t('pushPrefs.configured')
                  : t('pushPrefs.notConfigured')}
              </dd>
            </div>
          </dl>

          {!capabilities.supported ? (
            <p className="text-xs text-[var(--sq-warn-text)] bg-[var(--sq-warn-bg)] border border-[var(--sq-warn-border)] rounded-xl px-4 py-3 leading-relaxed">
              {t('pushPrefs.unsupportedMsg')}
            </p>
          ) : capabilities.permission === 'denied' ? (
            <p className="text-xs text-[var(--sq-warn-text)] bg-[var(--sq-warn-bg)] border border-[var(--sq-warn-border)] rounded-xl px-4 py-3 leading-relaxed">
              {t('pushPrefs.deniedMsg')}
            </p>
          ) : !pushServerConfig?.configured ? (
            <p className="sq-sage-panel text-xs text-[var(--sq-text)] border rounded-xl px-4 py-3 leading-relaxed">
              {t('pushPrefs.vapidMissingMsg')}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5">
            {capabilities.supported && capabilities.permission !== 'denied' ? (
              isPushSubscribedOnDevice ? (
                <button
                  type="button"
                  onClick={() => void handleDisableBrowserPush()}
                  disabled={isTogglingPush}
                  className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <BellOff className="h-4 w-4 text-[var(--sq-text-muted)]" aria-hidden="true" />
                  <span>
                    {isTogglingPush ? t('pushPrefs.disablingPush') : t('pushPrefs.disablePush')}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleEnableBrowserPush()}
                  disabled={isTogglingPush || !pushServerConfig?.vapidPublicKey}
                  className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isTogglingPush ? t('pushPrefs.enablingPush') : t('pushPrefs.enablePush')}
                  </span>
                </button>
              )
            ) : null}

            {isPushSubscribedOnDevice && pushServerConfig?.configured ? (
              <button
                type="button"
                onClick={() => void handleSendTestPush()}
                disabled={isSendingTest}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>
                  {isSendingTest ? t('pushPrefs.sendingTestPush') : t('pushPrefs.sendTestPush')}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
