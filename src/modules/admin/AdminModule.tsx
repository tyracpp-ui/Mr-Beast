import { BarChart3, Database, ShieldCheck, Upload } from 'lucide-react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { PageHeader, StatusSurface } from '../../components';
import { isSupabaseConfigured } from '../../lib/supabase';
import { AdminAnalyticsPage } from './AdminAnalyticsPage';
import { AdminBusinessesPage } from './AdminBusinessesPage';
import { AdminDataGovernancePage } from './AdminDataGovernancePage';
import { AdminImportPage } from './AdminImportPage';

export function AdminModule() {
  const tabs = [
    { to: '/admin/businesses', label: 'Verification Queue', icon: ShieldCheck },
    { to: '/admin/governance', label: 'Data Governance', icon: Database },
    { to: '/admin/import', label: 'Bulk Importer', icon: Upload },
    { to: '/admin/analytics', label: 'Audit & Coverage', icon: BarChart3 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Governance Dashboard"
        description="Verify onboarded businesses, govern Bhopal directory data quality and source evidence, import datasets in batches, and monitor coverage and audit logs."
      />

      <nav
        aria-label="Admin dashboard sections"
        className="flex flex-wrap items-center gap-2 border-b border-[var(--sq-border)] pb-3.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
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
          description="Admin business approvals, directory data governance, bulk dataset imports, and audit logs require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
        />
      ) : (
        <Routes>
          <Route index element={<Navigate to="/admin/businesses" replace />} />
          <Route path="businesses" element={<AdminBusinessesPage />} />
          <Route path="governance" element={<AdminDataGovernancePage />} />
          <Route path="import" element={<AdminImportPage />} />
          <Route path="analytics" element={<AdminAnalyticsPage />} />
          <Route path="*" element={<Navigate to="/admin/businesses" replace />} />
        </Routes>
      )}
    </div>
  );
}
