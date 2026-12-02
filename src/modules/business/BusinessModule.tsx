import { BarChart3, LayoutDashboard, ListOrdered, QrCode, Settings, ShoppingBag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { PageHeader, StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import { ownerService, type BusinessDiscoveryItem } from '../../services';
import { BusinessAnalyticsPage } from './BusinessAnalyticsPage';
import { BusinessOrdersPage } from './BusinessOrdersPage';
import { BusinessOverviewPage } from './BusinessOverviewPage';
import { BusinessQrPosterPage } from './BusinessQrPosterPage';
import { BusinessQueueConsolePage } from './BusinessQueueConsolePage';
import { BusinessSetupPage } from './BusinessSetupPage';

export function BusinessModule() {
  const { user } = useAuth();

  const [businesses, setBusinesses] = useState<BusinessDiscoveryItem[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOwnedBusinesses = useCallback(async () => {
    if (!user?.id) {
      setBusinesses([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const res = await ownerService.getOwnedBusinesses(user.id);
    if (!res.connected) {
      setBusinesses([]);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (res.error) {
      setErrorMessage(res.error);
      setIsLoading(false);
      return;
    }

    const list = res.data ?? [];
    setBusinesses(list);
    setSelectedBusinessId((prev) =>
      prev && list.some((b) => b.id === prev) ? prev : list[0]?.id ?? null
    );
    setErrorMessage(null);
    setIsLoading(false);
  }, [user?.id]);

  useEffect(() => {
    void loadOwnedBusinesses();
  }, [loadOwnedBusinesses]);

  const activeBusiness =
    businesses.find((b) => b.id === selectedBusinessId) ?? businesses[0] ?? null;

  const handleBusinessSaved = (saved: BusinessDiscoveryItem) => {
    setBusinesses((prev) => {
      const exists = prev.some((b) => b.id === saved.id);
      return exists ? prev.map((b) => (b.id === saved.id ? saved : b)) : [saved, ...prev];
    });
    setSelectedBusinessId(saved.id);
  };

  const tabs = [
    { to: '/business/overview', label: 'Overview', icon: LayoutDashboard },
    { to: '/business/queue', label: 'Live Queue', icon: ListOrdered },
    { to: '/business/orders', label: 'Orders & Products', icon: ShoppingBag },
    { to: '/business/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/business/setup', label: 'Setup & Profile', icon: Settings },
    { to: '/business/qr', label: 'Shop QR & Poster', icon: QrCode },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Owner Dashboard"
        description={
          activeBusiness
            ? `Managing ${activeBusiness.name}${activeBusiness.locality ? ` · ${activeBusiness.locality}` : ''}`
            : 'Create your shop profile, manage services & counters, operate your live queue, and print your Shop QR poster.'
        }
        action={
          businesses.length > 1 ? (
            <div>
              <label htmlFor="owner-business-select" className="sr-only">
                Select business
              </label>
              <select
                id="owner-business-select"
                value={activeBusiness?.id ?? ''}
                onChange={(e) => setSelectedBusinessId(e.target.value)}
                className="sq-input min-h-[44px] px-3.5 py-2 text-sm font-medium max-w-full"
              >
                {businesses.map((biz) => (
                  <option key={biz.id} value={biz.id}>
                    {biz.name}
                  </option>
                ))}
              </select>
            </div>
          ) : undefined
        }
      />

      {/* Business Sub-Navigation Tabs */}
      <nav
        aria-label="Business dashboard sections"
        className="flex flex-wrap items-center gap-2 pb-1 print:hidden"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'sq-btn-primary'
                    : 'sq-btn-secondary text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {!isSupabaseConfigured ? (
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Business setup, live queue operations, and Shop QR persistence require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
        />
      ) : errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load business workspace"
          description={errorMessage}
        />
      ) : isLoading ? (
        <div className="sq-glass-card h-44 animate-pulse" />
      ) : (
        <Routes>
          <Route
            index
            element={
              <Navigate
                to={activeBusiness ? '/business/overview' : '/business/setup'}
                replace
              />
            }
          />
          <Route
            path="overview"
            element={<BusinessOverviewPage business={activeBusiness} />}
          />
          <Route
            path="queue"
            element={
              <BusinessQueueConsolePage
                business={activeBusiness}
                onBusinessUpdated={handleBusinessSaved}
              />
            }
          />
          <Route
            path="orders"
            element={<BusinessOrdersPage business={activeBusiness} />}
          />
          <Route
            path="analytics"
            element={<BusinessAnalyticsPage business={activeBusiness} />}
          />
          <Route
            path="setup"
            element={
              <BusinessSetupPage
                business={activeBusiness}
                onBusinessSaved={handleBusinessSaved}
              />
            }
          />
          <Route
            path="qr"
            element={<BusinessQrPosterPage business={activeBusiness} />}
          />
          <Route path="*" element={<Navigate to="/business/overview" replace />} />
        </Routes>
      )}
    </div>
  );
}
