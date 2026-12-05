import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Flag,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusSurface } from '../../components';
import type { DataQualityStatus, FieldReviewStatus } from '../../lib/businessQualityEngine';
import { formatCategoryLabel } from '../../lib/categories';
import {
  adminService,
  type AdminDataGovernanceOverview,
  type AdminDataGovernanceRecord,
} from '../../services/adminService';

type StatusFilterOption = 'ALL' | DataQualityStatus;

function statusTextTone(status: DataQualityStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'text-[var(--sq-success-text)]';
    case 'PARTIALLY_VERIFIED':
      return 'text-[var(--sq-accent)]';
    case 'NEEDS_REVIEW':
      return 'text-[var(--sq-warn-text)]';
    case 'CLOSED_OR_UNTRACEABLE':
      return 'text-[var(--sq-danger-text)]';
  }
}

function statusHumanLabel(status: DataQualityStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'Verified';
    case 'PARTIALLY_VERIFIED':
      return 'Partially Verified';
    case 'NEEDS_REVIEW':
      return 'Needs Review';
    case 'CLOSED_OR_UNTRACEABLE':
      return 'Closed / Untraceable';
  }
}

function reviewTone(status: FieldReviewStatus): string {
  switch (status) {
    case 'accepted':
      return 'text-[var(--sq-success-text)]';
    case 'rejected':
      return 'text-[var(--sq-danger-text)]';
    case 'needs_review':
      return 'text-[var(--sq-warn-text)]';
    default:
      return 'text-[var(--sq-text-subtle)]';
  }
}

export function AdminDataGovernancePage() {
  const [overview, setOverview] = useState<AdminDataGovernanceOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('ALL');
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [noteByKey, setNoteByKey] = useState<Record<string, string>>({});
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    const res = await adminService.getDataGovernanceOverview();
    if (res.error || !res.data) {
      setErrorMessage(res.error ?? 'Unable to load Bhopal directory governance metrics.');
      setIsLoading(false);
      return;
    }
    setOverview(res.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredRecords = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.records.filter((rec) => {
      if (statusFilter !== 'ALL' && rec.qualityStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        rec.slug.toLowerCase().includes(q) ||
        rec.locality.toLowerCase().includes(q) ||
        rec.category.toLowerCase().includes(q) ||
        rec.subcategory.toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, statusFilter]);

  const handleFieldReview = async (
    record: AdminDataGovernanceRecord,
    fieldName: string,
    reviewStatus: 'accepted' | 'rejected' | 'needs_review'
  ) => {
    const key = `${record.slug}::${fieldName}`;
    setSubmittingKey(key);
    setActionBanner(null);

    const res = await adminService.reviewFieldEvidence({
      slug: record.slug,
      fieldName,
      reviewStatus,
      reviewNotes: noteByKey[key],
    });

    setSubmittingKey(null);

    if (res.error || !res.data) {
      setActionBanner({
        tone: 'error',
        text: res.error ?? 'Failed to record evidence review decision.',
      });
      return;
    }

    const outcome = res.data;
    setOverview((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        records: prev.records.map((r) => {
          if (r.slug !== record.slug) return r;
          return {
            ...r,
            evidence: r.evidence.map((ev) =>
              ev.field_name === fieldName
                ? {
                    ...ev,
                    review_status: outcome.reviewStatus,
                    reviewed_at: outcome.reviewedAt,
                    notes: noteByKey[key]?.trim() || ev.notes,
                  }
                : ev
            ),
          };
        }),
      };
    });

    setActionBanner({
      tone: outcome.persistedToEvidenceTable ? 'success' : 'warning',
      text: outcome.persistenceNotice
        ? `${record.name} (${fieldName}) marked ${outcome.reviewStatus}. ${outcome.persistenceNotice}`
        : `${record.name} (${fieldName}) marked ${outcome.reviewStatus} and persisted to governance audit trail.`,
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4 py-2" role="status" aria-live="polite">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="sq-glass-card h-24 animate-pulse" />
          ))}
        </div>
        <div className="sq-glass-card h-64 animate-pulse" />
      </div>
    );
  }

  if (errorMessage || !overview) {
    return (
      <StatusSurface
        tone="error"
        title="Unable to load Data Governance Console"
        description={errorMessage ?? 'Admin session is required to inspect Bhopal directory evidence.'}
        action={
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="sq-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        }
      />
    );
  }

  const { summary } = overview;
  const total = Math.max(1, summary.totalAudited);

  const completenessRows = [
    { label: 'Evidence URLs', count: summary.completeness.evidenceUrls },
    { label: 'Primary Phone', count: summary.completeness.phone },
    { label: 'Factual Description', count: summary.completeness.description },
    { label: 'Informational Services', count: summary.completeness.publicServices },
    { label: 'Official Website', count: summary.completeness.website },
    { label: 'Bhopal PIN Code', count: summary.completeness.pinCode },
    { label: 'Verified 7-Day Hours', count: summary.completeness.operatingHours },
    { label: 'Public Email', count: summary.completeness.publicEmail },
    { label: 'Verified Branch GPS', count: summary.completeness.coordinates },
    { label: 'Official Media / Logos', count: summary.completeness.images },
    { label: 'WhatsApp Number', count: summary.completeness.whatsapp },
    { label: 'Secondary Phone', count: summary.completeness.secondaryPhone },
  ];

  const securityInvariantViolations = overview.records.filter((r) => !r.securityInvariantOk).length;

  return (
    <div className="space-y-6">
      {/* Governance Guardrail Notice */}
      <section className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <ShieldAlert className="h-5 w-5 text-[var(--sq-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
              Bhopal Public Directory Governance (`bhopal_public_directory_2026`)
            </h2>
            <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
              Field-level evidence reviews govern directory accuracy only. Accepting evidence{' '}
              <strong className="text-[var(--sq-text-strong)]">never</strong> enables{' '}
              <code className="font-mono">booking_enabled</code>, modifies{' '}
              <code className="font-mono">owner_id</code>, or bypasses business owner verification.
            </p>
            <p className="text-xs font-mono tabular-nums text-[var(--sq-text-subtle)]">
              Live DB rows matched: {overview.liveDirectoryRowCount}/46 · Enrichment tables:{' '}
              {overview.migrationApplied ? 'Applied' : 'Awaiting manual SQL migration'} · Security
              invariant violations: {securityInvariantViolations}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh Audit</span>
        </button>
      </section>

      {actionBanner ? (
        <StatusSurface
          tone={actionBanner.tone}
          title={
            actionBanner.tone === 'error'
              ? 'Review Action Failed'
              : actionBanner.tone === 'warning'
                ? 'Logged to Admin Audit Trail'
                : 'Evidence Review Saved'
          }
          description={actionBanner.text}
        />
      ) : null}

      {/* Top KPI Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4">
          <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Audited Listings</dt>
          <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
            {summary.totalAudited}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4">
          <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Source Verified</dt>
          <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-success-text)]">
            {summary.statusCounts.VERIFIED}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4">
          <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Partially Verified</dt>
          <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-accent)]">
            {summary.statusCounts.PARTIALLY_VERIFIED}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4">
          <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Needs Review</dt>
          <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-warn-text)]">
            {summary.statusCounts.NEEDS_REVIEW}
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4">
          <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Avg Confidence</dt>
          <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
            {summary.averageConfidence}%
          </dd>
        </div>
        <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-4">
          <dt className="text-xs font-semibold text-[var(--sq-text-subtle)]">Avg Completeness</dt>
          <dd className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-[var(--sq-text-strong)]">
            {summary.averageCompleteness}%
          </dd>
        </div>
      </dl>

      {/* Field Completeness Matrix + Category & Locality Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sq-border)] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                Field Completeness Coverage
              </h3>
              <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                Unsupported or unpublished fields intentionally remain NULL.
              </p>
            </div>
            <Database className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
          </div>
          <div className="p-5 space-y-3">
            {completenessRows.map((item) => {
              const pct = Math.round((item.count / total) * 100);
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--sq-text)]">{item.label}</span>
                    <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                      {item.count}/{summary.totalAudited} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--sq-surface-soft)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--sq-accent)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="space-y-6">
          {/* Category Quality Table */}
          <section className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sq-border)]">
              <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                Category Quality Breakdown
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-subtle)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Category</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Total</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Verified</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Review</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Conf.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sq-border)]">
                  {summary.categoryBreakdown.map((cat) => (
                    <tr key={cat.category}>
                      <td className="px-4 py-2.5 font-medium text-[var(--sq-text-strong)]">
                        {formatCategoryLabel(cat.category)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{cat.total}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--sq-success-text)]">
                        {cat.verified}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--sq-warn-text)]">
                        {cat.needsReview}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {cat.avgConfidence}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Locality Coverage Table */}
          <section className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sq-border)]">
              <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                Bhopal Locality Coverage
              </h3>
            </div>
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-subtle)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Locality</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Total</th>
                    <th className="px-3 py-2.5 font-semibold text-right">GPS</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Hours</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Conf.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sq-border)]">
                  {summary.localityBreakdown.map((loc) => (
                    <tr key={loc.locality}>
                      <td className="px-4 py-2 font-medium text-[var(--sq-text-strong)]">
                        {loc.locality}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{loc.total}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {loc.withCoords}/{loc.total}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {loc.withHours}/{loc.total}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">
                        {loc.avgConfidence}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* 46-Business Evidence Inspector */}
      <section className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
              Audited Bhopal Business Records &amp; Field-Level Evidence Inspector
            </h3>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Expand any business to inspect source URLs, existing vs enriched values, conflicts, and record admin review decisions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--sq-text-subtle)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search business or locality..."
                aria-label="Search audited businesses"
                className="sq-input min-h-[38px] rounded-xl pl-8 pr-3 py-1.5 text-xs w-56"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterOption)}
              aria-label="Filter by verification status"
              className="sq-input min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-medium"
            >
              <option value="ALL">All Statuses ({summary.totalAudited})</option>
              <option value="VERIFIED">Verified ({summary.statusCounts.VERIFIED})</option>
              <option value="PARTIALLY_VERIFIED">
                Partially Verified ({summary.statusCounts.PARTIALLY_VERIFIED})
              </option>
              <option value="NEEDS_REVIEW">
                Needs Review ({summary.statusCounts.NEEDS_REVIEW})
              </option>
              <option value="CLOSED_OR_UNTRACEABLE">
                Closed / Untraceable ({summary.statusCounts.CLOSED_OR_UNTRACEABLE})
              </option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-[var(--sq-border)]">
          {filteredRecords.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[var(--sq-text-muted)]">
              No audited Bhopal businesses matched your search or status filter.
            </p>
          ) : (
            filteredRecords.map((rec) => {
              const isExpanded = expandedSlug === rec.slug;
              return (
                <div key={rec.slug} className="bg-[var(--sq-surface)]">
                  <button
                    type="button"
                    onClick={() => setExpandedSlug(isExpanded ? null : rec.slug)}
                    aria-expanded={isExpanded}
                    className="w-full px-5 py-3.5 text-left flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--sq-surface-soft)] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-bold text-[var(--sq-text-strong)]">
                          {rec.name}
                        </span>
                        <span className={`text-xs font-bold ${statusTextTone(rec.qualityStatus)}`}>
                          {statusHumanLabel(rec.qualityStatus)}
                        </span>
                        {rec.conflictFields.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sq-warn-text)]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {rec.conflictFields.length} conflict
                            {rec.conflictFields.length === 1 ? '' : 's'}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[var(--sq-text-muted)]">
                        {formatCategoryLabel(rec.category)} · {rec.subcategory} · {rec.locality}
                        {rec.pin_code ? ` (${rec.pin_code})` : ''} · GPS:{' '}
                        {rec.hasVerifiedCoordinates ? 'Verified' : 'NULL'} · Hours:{' '}
                        {rec.hasVerifiedHours ? 'Verified' : 'NULL'} · Evidence:{' '}
                        <span className="font-mono tabular-nums">{rec.evidence.length}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-xs font-mono tabular-nums">
                      <span className="text-[var(--sq-text-strong)] font-semibold">
                        Conf {rec.confidenceScore}
                      </span>
                      <span className="text-[var(--sq-text-muted)]">
                        Comp {rec.completenessScore}%
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-[var(--sq-text-subtle)]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[var(--sq-text-subtle)]" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isExpanded ? (
                    <div className="px-5 pb-5 pt-2 bg-[var(--sq-surface-soft)] border-t border-[var(--sq-border-subtle)] space-y-4">
                      {/* Audit Issues Summary */}
                      {rec.issues.length > 0 ? (
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-[var(--sq-text-strong)]">
                            Audit Findings ({rec.issues.length})
                          </p>
                          <ul className="space-y-1 text-xs text-[var(--sq-text-muted)]">
                            {rec.issues.map((issue, idx) => (
                              <li key={`${issue.code}-${idx}`} className="flex items-start gap-2">
                                <span
                                  className={`font-mono uppercase text-[10px] font-bold mt-0.5 ${
                                    issue.severity === 'critical'
                                      ? 'text-[var(--sq-danger-text)]'
                                      : issue.severity === 'warning'
                                        ? 'text-[var(--sq-warn-text)]'
                                        : 'text-[var(--sq-text-subtle)]'
                                  }`}
                                >
                                  [{issue.severity}]
                                </span>
                                <span>
                                  <strong className="text-[var(--sq-text)]">{issue.field}:</strong>{' '}
                                  {issue.message}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {/* Field-Level Evidence Table */}
                      <div className="overflow-x-auto rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)]">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-subtle)]">
                            <tr>
                              <th className="px-3.5 py-2.5 font-semibold">Field</th>
                              <th className="px-3.5 py-2.5 font-semibold">Existing → Enriched</th>
                              <th className="px-3.5 py-2.5 font-semibold">Source &amp; Confidence</th>
                              <th className="px-3.5 py-2.5 font-semibold">Review Decision</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--sq-border)]">
                            {rec.evidence.map((ev) => {
                              const key = `${rec.slug}::${ev.field_name}`;
                              const isBusy = submittingKey === key;
                              return (
                                <tr key={ev.field_name} className="align-top">
                                  <td className="px-3.5 py-3 font-mono font-semibold text-[var(--sq-text-strong)] whitespace-nowrap">
                                    <div>{ev.field_name}</div>
                                    <div
                                      className={`text-[11px] font-sans font-semibold mt-0.5 ${reviewTone(
                                        ev.review_status
                                      )}`}
                                    >
                                      {ev.review_status}
                                    </div>
                                  </td>
                                  <td className="px-3.5 py-3 max-w-xs space-y-1">
                                    <div className="text-[var(--sq-text-subtle)]">
                                      Prev:{' '}
                                      <span className="font-mono break-all">
                                        {ev.existing_value ?? 'NULL'}
                                      </span>
                                    </div>
                                    <div className="text-[var(--sq-text-strong)]">
                                      New:{' '}
                                      <span className="font-mono break-all">
                                        {ev.enriched_value ?? 'NULL'}
                                      </span>
                                    </div>
                                    {ev.notes ? (
                                      <p className="text-[11px] text-[var(--sq-text-muted)] leading-snug">
                                        {ev.notes}
                                      </p>
                                    ) : null}
                                  </td>
                                  <td className="px-3.5 py-3 space-y-1">
                                    <div className="font-mono tabular-nums text-[var(--sq-text)]">
                                      {ev.confidence_score}/100 · {ev.evidence_date}
                                    </div>
                                    <div className="text-[11px] text-[var(--sq-text-subtle)]">
                                      {ev.source_type}
                                    </div>
                                    <a
                                      href={ev.source_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--sq-accent)] hover:underline break-all"
                                    >
                                      <span>Open Source</span>
                                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  </td>
                                  <td className="px-3.5 py-3 space-y-2 min-w-[210px]">
                                    <input
                                      type="text"
                                      value={noteByKey[key] ?? ''}
                                      onChange={(e) =>
                                        setNoteByKey((prev) => ({
                                          ...prev,
                                          [key]: e.target.value,
                                        }))
                                      }
                                      placeholder="Optional review note..."
                                      aria-label={`Review note for ${ev.field_name}`}
                                      className="sq-input w-full min-h-[32px] rounded-lg px-2.5 py-1 text-[11px]"
                                    />
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleFieldReview(rec, ev.field_name, 'accepted')
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sq-success-text)] hover:border-[var(--sq-success-text)] disabled:opacity-50 cursor-pointer"
                                      >
                                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                        <span>Accept</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleFieldReview(rec, ev.field_name, 'rejected')
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sq-danger-text)] hover:border-[var(--sq-danger-text)] disabled:opacity-50 cursor-pointer"
                                      >
                                        <XCircle className="h-3 w-3" aria-hidden="true" />
                                        <span>Reject</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleFieldReview(rec, ev.field_name, 'needs_review')
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sq-warn-text)] hover:border-[var(--sq-warn-text)] disabled:opacity-50 cursor-pointer"
                                      >
                                        <Flag className="h-3 w-3" aria-hidden="true" />
                                        <span>Flag</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
