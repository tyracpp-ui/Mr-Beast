import { CheckCircle2, MapPin, RefreshCw, UserPlus, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import { evaluateBusinessVerificationReadiness } from '../../lib/businessIntelligence';
import { formatCategoryLabel } from '../../lib/categories';
import { hasValidCoordinates } from '../../lib/location';
import {
  adminService,
  type AdminBusinessFilter,
  type BusinessDiscoveryItem,
} from '../../services';

export function AdminBusinessesPage() {
  const { user } = useAuth();

  const [filter, setFilter] = useState<AdminBusinessFilter>('pending_unverified');
  const [businesses, setBusinesses] = useState<BusinessDiscoveryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [ownerEmailById, setOwnerEmailById] = useState<Record<string, string>>({});

  const loadBusinesses = useCallback(async () => {
    setIsLoading(true);
    const res = await adminService.listBusinessesForReview(filter);
    if (res.error) {
      setErrorMessage(res.error);
      setBusinesses([]);
    } else {
      setErrorMessage(null);
      setBusinesses(res.data ?? []);
    }
    setIsLoading(false);
  }, [filter]);

  useEffect(() => {
    void loadBusinesses();
  }, [loadBusinesses]);

  const handleDecision = async (biz: BusinessDiscoveryItem, decision: 'approve' | 'reject') => {
    if (!user?.id) return;
    setActionError(null);
    setActionFeedback(null);
    setBusyId(biz.id);

    const res = await adminService.reviewBusiness({
      adminId: user.id,
      businessId: biz.id,
      businessName: biz.name,
      previousStatus: biz.status ?? null,
      decision,
      note: notesById[biz.id] ?? '',
    });
    setBusyId(null);

    if (res.error) {
      setActionError(res.error);
      return;
    }

    setActionFeedback(
      decision === 'approve'
        ? `Approved "${biz.name}" (status = bookable, booking_enabled = true) and logged to admin_logs.`
        : `Rejected "${biz.name}" (status = rejected) and logged to admin_logs.`
    );
    setNotesById((prev) => {
      const next = { ...prev };
      delete next[biz.id];
      return next;
    });
    await loadBusinesses();
  };

  const handleAssignOwner = async (biz: BusinessDiscoveryItem) => {
    const email = (ownerEmailById[biz.id] ?? '').trim().toLowerCase();
    if (!email) {
      setActionError('Enter a verified business_owner email address to assign ownership.');
      return;
    }

    setActionError(null);
    setActionFeedback(null);
    setAssigningId(biz.id);
    const res = await adminService.assignBusinessOwnership(biz.id, email);
    setAssigningId(null);

    if (res.error) {
      setActionError(res.error);
      return;
    }

    setActionFeedback(`Assigned "${biz.name}" ownership to ${email} and logged to admin_logs.`);
    setOwnerEmailById((prev) => {
      const next = { ...prev };
      delete next[biz.id];
      return next;
    });
    await loadBusinesses();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="sq-theme-segment inline-flex flex-wrap items-center gap-1 rounded-xl border p-1">
          {(
            [
              { id: 'pending_unverified', label: 'Pending & Unverified' },
              { id: 'osm_map_listings', label: 'Map Listings (OSM)' },
              { id: 'bookable_verified', label: 'Verified / Bookable' },
              { id: 'rejected', label: 'Rejected' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                filter === tab.id
                  ? 'sq-theme-segment-active'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadBusinesses()}
          disabled={isLoading}
          className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh Queue</span>
        </button>
      </div>

      {errorMessage ? (
        <StatusSurface tone="error" title="Could not load verification queue" description={errorMessage} />
      ) : null}

      {actionError ? (
        <StatusSurface tone="error" title="Governance action failed" description={actionError} />
      ) : null}

      {actionFeedback ? (
        <StatusSurface tone="success" title="Audit action recorded" description={actionFeedback} />
      ) : null}

      {isLoading ? (
        <div className="h-44 rounded-3xl border border-[var(--sq-border)] bg-[var(--sq-surface)] animate-pulse" />
      ) : businesses.length === 0 ? (
        <div className="sq-glass-card p-6 text-sm text-[var(--sq-text-muted)]">
          {filter === 'pending_unverified'
            ? 'No pending or unverified businesses are waiting in the verification queue.'
            : filter === 'osm_map_listings'
              ? 'No OpenStreetMap directory listings found.'
              : 'No businesses matched this status filter.'}
        </div>
      ) : (
        <div className="space-y-4">
          {businesses.map((biz) => {
            const isBusy = busyId === biz.id;
            const isAssigning = assigningId === biz.id;
            const statusText = biz.status ?? 'pending';
            const hasCoords = hasValidCoordinates(biz.lat, biz.lng);
            const activeCountersCount = biz.active_counters_count ?? 0;
            const readiness = evaluateBusinessVerificationReadiness({
              business: biz,
              activeServicesCount: biz.active_services_count,
              activeCountersCount,
            });

            return (
              <article key={biz.id} className="sq-glass-card p-5 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--sq-border)] pb-3.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[var(--sq-text-strong)]">{biz.name}</h2>
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                          readiness.isOsmSource
                            ? 'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)]'
                            : 'border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]'
                        }`}
                      >
                        {readiness.isOsmSource ? 'OSM Map Listing (Map-Only)' : 'SmartQ Merchant'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--sq-text-muted)]">
                      <span>{formatCategoryLabel(biz.category)}</span>
                      {biz.subcategory ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{biz.subcategory}</span>
                        </>
                      ) : null}
                      {biz.slug ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[var(--sq-text-subtle)]">
                            /shop/{biz.slug}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-xs sm:text-right shrink-0 space-y-0.5">
                    <p
                      className={`font-bold capitalize ${
                        statusText === 'bookable' || statusText === 'verified'
                          ? 'text-[var(--sq-success-text)]'
                          : statusText === 'rejected'
                            ? 'text-[var(--sq-danger-text)]'
                            : 'text-[var(--sq-warn-text)]'
                      }`}
                    >
                      Status: {statusText}
                    </p>
                    <p className="text-[var(--sq-text-muted)]">
                      Booking: {biz.supports_smartq_booking ? 'Enabled' : 'Disabled'}
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div>
                    <dt className="text-[var(--sq-text-subtle)] font-medium">Locality / Ward</dt>
                    <dd className="text-[var(--sq-text-strong)] mt-0.5">
                      {[biz.locality, biz.ward ? `Ward ${biz.ward}` : null, biz.city]
                        .filter(Boolean)
                        .join(' · ') || 'Not provided'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[var(--sq-text-subtle)] font-medium">Address</dt>
                    <dd className="text-[var(--sq-text-strong)] mt-0.5">
                      {biz.address || 'Not provided'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[var(--sq-text-subtle)] font-medium">Public Phone</dt>
                    <dd className="font-mono text-[var(--sq-text-strong)] mt-0.5">
                      {biz.phone || 'Not provided'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[var(--sq-text-subtle)] font-medium">
                      Coordinates &amp; Source
                    </dt>
                    <dd className="text-[var(--sq-text-strong)] mt-0.5 space-y-0.5">
                      <div className="flex items-center gap-1 font-mono tabular-nums">
                        <MapPin className="h-3 w-3 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                        <span>
                          {hasCoords
                            ? `${(biz.lat as number).toFixed(4)}, ${(biz.lng as number).toFixed(4)}`
                            : 'No coordinates'}
                        </span>
                      </div>
                      {biz.data_source ? (
                        <div className="text-[var(--sq-text-muted)]">Source: {biz.data_source}</div>
                      ) : null}
                    </dd>
                  </div>
                </dl>

                {/* Readiness Checklist */}
                <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] px-4 py-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-medium">
                    <span className={readiness.hasOwner ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-warn-text)]'}>
                      Owner: {readiness.hasOwner ? 'Assigned' : 'Unassigned'}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        readiness.hasActiveService ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-warn-text)]'
                      }`}
                    >
                      Active Services: {biz.active_services_count}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        readiness.hasActiveCounter ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-warn-text)]'
                      }`}
                    >
                      Active Counters: {activeCountersCount}
                    </span>
                  </div>
                  {readiness.blockingReasons.length > 0 ? (
                    <p className="text-[var(--sq-warn-text)]">
                      Approval blocked: {readiness.blockingReasons.join(' · ')}
                    </p>
                  ) : (
                    <p className="text-[var(--sq-success-text)] font-semibold">
                      Ready for SmartQ verified booking approval.
                    </p>
                  )}
                </div>

                {/* Inline Ownership Assignment (Admin) */}
                {!readiness.isOsmSource ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center pt-1">
                    <label htmlFor={`owner-email-${biz.id}`} className="sr-only">
                      Assign business owner email for {biz.name}
                    </label>
                    <input
                      id={`owner-email-${biz.id}`}
                      type="email"
                      value={ownerEmailById[biz.id] ?? ''}
                      onChange={(e) =>
                        setOwnerEmailById((prev) => ({ ...prev, [biz.id]: e.target.value }))
                      }
                      placeholder={
                        readiness.hasOwner
                          ? 'Reassign owner by business_owner email...'
                          : 'Assign owner by business_owner email...'
                      }
                      className="sq-input flex-1 min-h-[40px] px-3.5 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isAssigning}
                      onClick={() => void handleAssignOwner(biz)}
                      className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>{isAssigning ? 'Assigning...' : 'Assign Owner'}</span>
                    </button>
                  </div>
                ) : null}

                {/* Review Note & Approve/Reject Controls */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center pt-3 border-t border-[var(--sq-border)]">
                  <div className="flex-1 min-w-0">
                    <label htmlFor={`note-${biz.id}`} className="sr-only">
                      Review audit note for {biz.name}
                    </label>
                    <input
                      id={`note-${biz.id}`}
                      type="text"
                      value={notesById[biz.id] ?? ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [biz.id]: e.target.value }))
                      }
                      placeholder="Optional audit note (logged in admin_logs)"
                      className="sq-input w-full min-h-[42px] px-3.5 py-2 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy || !readiness.canApprove}
                      title={
                        !readiness.canApprove
                          ? readiness.blockingReasons.join('; ')
                          : 'Approve for live SmartQ booking'
                      }
                      onClick={() => void handleDecision(biz, 'approve')}
                      className="sq-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isBusy ? 'Saving...' : 'Approve (Bookable)'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(biz, 'reject')}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-surface)] px-4 py-2 text-xs font-semibold text-[var(--sq-danger-text)] hover:bg-[var(--sq-danger-bg)] disabled:opacity-50 whitespace-nowrap transition-colors"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

