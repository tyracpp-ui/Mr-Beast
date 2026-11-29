import {
  Building2,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FlaskConical,
  MapPin,
  Play,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { StatusSurface } from '../../components';
import { useLocationContext } from '../../contexts/LocationContext';
import {
  SAMPLE_BUSINESS_CSV_TEMPLATE,
  SAMPLE_BUSINESS_JSON_TEMPLATE,
  SAMPLE_DEMO_DATASET_JSON_TEMPLATE,
  SAMPLE_LOCALITIES_CSV_TEMPLATE,
  buildFailedRowsCsv,
  downloadTextFile,
  extractRawLocalitiesFromFile,
  extractRawRecordsFromFile,
  isOpenStreetMapSource,
  validateImportRecordsInChunks,
  validateLocalityRecordsInChunks,
  type FailedImportRowReport,
  type ImportRowStatus,
  type ParsedImportRow,
  type ParsedLocalityImportRow,
} from '../../lib/bulkImport';
import { formatCategoryLabel } from '../../lib/categories';
import {
  adminService,
  type BulkImportTargetStatus,
  type DryRunBusinessesResult,
  type ImportServerStatus,
} from '../../services';

const BATCH_SIZE = 25;
const PREVIEW_LIMIT = 100;

type ImportDatasetMode = 'businesses' | 'localities';

interface ImportExecutionSummary {
  mode: ImportDatasetMode;
  createdCount: number;
  servicesInsertedCount: number;
  countersInsertedCount: number;
  productsInsertedCount: number;
  osmForcedUnverifiedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  failedReportRows: FailedImportRowReport[];
}

export function AdminImportPage() {
  const { refreshLocalities } = useLocationContext();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [datasetMode, setDatasetMode] = useState<ImportDatasetMode>('businesses');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [targetStatus, setTargetStatus] = useState<BulkImportTargetStatus>('unverified');
  const [defaultDataSource, setDefaultDataSource] = useState('bhopal_dataset_import');

  const [serverStatus, setServerStatus] = useState<ImportServerStatus | null>(null);
  const [isCheckingServer, setIsCheckingServer] = useState(true);

  const [isParsing, setIsParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState<{ processed: number; total: number } | null>(
    null
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedBusinesses, setParsedBusinesses] = useState<ParsedImportRow[]>([]);
  const [parsedLocalities, setParsedLocalities] = useState<ParsedLocalityImportRow[]>([]);
  const [previewFilter, setPreviewFilter] = useState<'all' | ImportRowStatus>('all');

  const [isDryRunning, setIsDryRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<DryRunBusinessesResult | null>(null);

  const [isImporting, setIsImporting] = useState(false);
  const [importFatalError, setImportFatalError] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<{
    processed: number;
    total: number;
  } | null>(null);
  const [summary, setSummary] = useState<ImportExecutionSummary | null>(null);

  const checkServerReadiness = useCallback(async () => {
    setIsCheckingServer(true);
    const status = await adminService.getImportServerStatus();
    setServerStatus(status);
    setIsCheckingServer(false);
  }, []);

  useEffect(() => {
    void checkServerReadiness();
  }, [checkServerReadiness]);

  const handleModeSwitch = (nextMode: ImportDatasetMode) => {
    if (isParsing || isImporting || isDryRunning) return;
    setDatasetMode(nextMode);
    setSelectedFileName(null);
    setParseError(null);
    setImportFatalError(null);
    setDryRunResult(null);
    setParsedBusinesses([]);
    setParsedLocalities([]);
    setSummary(null);
    setImportProgress(null);
    setPreviewFilter('all');
    setDefaultDataSource(
      nextMode === 'businesses' ? 'bhopal_dataset_import' : 'bhopal_official_ward_reference'
    );
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const activeRows = datasetMode === 'businesses' ? parsedBusinesses : parsedLocalities;

  const counts = useMemo(() => {
    let ready = 0;
    let duplicate = 0;
    let invalid = 0;
    let osmCount = 0;
    for (const row of activeRows) {
      if (row.validationStatus === 'ready') ready += 1;
      else if (row.validationStatus === 'duplicate') duplicate += 1;
      else invalid += 1;
      if ('is_osm' in row && row.is_osm) {
        osmCount += 1;
      }
    }
    return { total: activeRows.length, ready, duplicate, invalid, osmCount };
  }, [activeRows]);

  const defaultSourceIsOsm = useMemo(
    () => isOpenStreetMapSource({ data_source: defaultDataSource }),
    [defaultDataSource]
  );

  const serverReadyForImport = Boolean(serverStatus?.ok && serverStatus.rlsBypassReady);

  const previewBusinesses = useMemo(() => {
    const filtered =
      previewFilter === 'all'
        ? parsedBusinesses
        : parsedBusinesses.filter((r) => r.validationStatus === previewFilter);
    return filtered.slice(0, PREVIEW_LIMIT);
  }, [parsedBusinesses, previewFilter]);

  const previewLocalities = useMemo(() => {
    const filtered =
      previewFilter === 'all'
        ? parsedLocalities
        : parsedLocalities.filter((r) => r.validationStatus === previewFilter);
    return filtered.slice(0, PREVIEW_LIMIT);
  }, [parsedLocalities, previewFilter]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setParseError(null);
    setImportFatalError(null);
    setDryRunResult(null);
    setSummary(null);
    setParsedBusinesses([]);
    setParsedLocalities([]);
    setIsParsing(true);
    setParseProgress({ processed: 0, total: 1 });

    try {
      const text = await file.text();

      if (datasetMode === 'businesses') {
        const { records, error } = extractRawRecordsFromFile(file.name, text);
        if (error) {
          setParseError(error);
          setIsParsing(false);
          setParseProgress(null);
          return;
        }
        if (records.length === 0) {
          setParseError('No business rows were found in the uploaded file.');
          setIsParsing(false);
          setParseProgress(null);
          return;
        }

        const existingRes = await adminService.getExistingBusinessSignatures();
        if (existingRes.error) {
          setParseError(
            `Could not load existing businesses for duplicate check: ${existingRes.error}`
          );
          setIsParsing(false);
          setParseProgress(null);
          return;
        }

        const validated = await validateImportRecordsInChunks({
          records,
          existingSignatures: existingRes.data ?? [],
          defaultDataSource,
          chunkSize: 150,
          onProgress: (processed, total) => setParseProgress({ processed, total }),
        });

        setParsedBusinesses(validated);
      } else {
        const { records, error } = extractRawLocalitiesFromFile(file.name, text);
        if (error) {
          setParseError(error);
          setIsParsing(false);
          setParseProgress(null);
          return;
        }
        if (records.length === 0) {
          setParseError('No locality rows were found in the uploaded file.');
          setIsParsing(false);
          setParseProgress(null);
          return;
        }

        const existingRes = await adminService.getExistingLocalitySignatures();
        if (existingRes.error) {
          setParseError(existingRes.error);
          setIsParsing(false);
          setParseProgress(null);
          return;
        }

        const validated = await validateLocalityRecordsInChunks({
          records,
          existingLocalities: existingRes.data ?? [],
          defaultDataSource,
          chunkSize: 150,
          onProgress: (processed, total) => setParseProgress({ processed, total }),
        });

        setParsedLocalities(validated);
      }

      setIsParsing(false);
      setParseProgress(null);
    } catch {
      setParseError(
        'Unable to read the uploaded file. Ensure it is a valid UTF-8 CSV or JSON file.'
      );
      setIsParsing(false);
      setParseProgress(null);
    }
  };

  const handleRunServerDryRun = async (useSyntheticProbe = false) => {
    setIsDryRunning(true);
    setImportFatalError(null);
    setDryRunResult(null);

    const rowsToTest = useSyntheticProbe
      ? [
          {
            rowNumber: 1,
            name: '[Dry-Run Probe] Bhopal OSM Sample Clinic',
            slug: 'dry-run-probe-bhopal-osm-sample-clinic',
            category: 'healthcare',
            locality: 'MP Nagar',
            city: 'Bhopal',
            lat: 23.2332,
            lng: 77.4343,
            data_source: 'openstreetmap',
            verification_status: 'verified',
            booking_enabled: true,
          },
        ]
      : parsedBusinesses.slice(0, 2500);

    const result = await adminService.dryRunBusinessImport({
      rows: rowsToTest,
      targetStatus: useSyntheticProbe ? 'verified' : targetStatus,
    });

    setDryRunResult(result);
    setIsDryRunning(false);
  };

  const handleRunImport = async () => {
    setImportFatalError(null);

    if (datasetMode === 'businesses') {
      const readyRows = parsedBusinesses.filter((r) => r.validationStatus === 'ready');
      if (readyRows.length === 0) return;

      setIsImporting(true);
      setSummary(null);
      setImportProgress({ processed: 0, total: readyRows.length });

      let createdCount = 0;
      let servicesInsertedCount = 0;
      let countersInsertedCount = 0;
      let productsInsertedCount = 0;
      let osmForcedUnverifiedCount = 0;
      const failedReportRows: FailedImportRowReport[] = parsedBusinesses
        .filter((r) => r.validationStatus === 'invalid')
        .map((r) => ({
          rowNumber: r.rowNumber,
          name: r.rawName,
          category: r.rawCategory,
          locality: r.locality ?? '',
          errorReason: r.reason ?? 'Validation failed',
        }));

      let detectedPhoneColumn: 'public_phone' | 'phone' = 'public_phone';
      let abortedMessage: string | null = null;

      for (let offset = 0; offset < readyRows.length; offset += BATCH_SIZE) {
        const batch = readyRows.slice(offset, offset + BATCH_SIZE);
        const { outcome, detectedPhoneColumn: nextPhoneCol } =
          await adminService.insertBusinessBatch({
            rows: batch,
            targetStatus,
            phoneColumnMode: detectedPhoneColumn,
          });

        if (outcome.fatalError) {
          abortedMessage = outcome.fatalError;
          setImportFatalError(outcome.fatalError);
          break;
        }

        detectedPhoneColumn = nextPhoneCol;
        createdCount += outcome.insertedCount;
        servicesInsertedCount += outcome.servicesInsertedCount;
        countersInsertedCount += outcome.countersInsertedCount;
        productsInsertedCount += outcome.productsInsertedCount;
        osmForcedUnverifiedCount += outcome.osmForcedUnverifiedCount ?? 0;

        for (const failure of outcome.failedRows) {
          failedReportRows.push({
            rowNumber: failure.row.rowNumber,
            name: failure.row.name,
            category: failure.row.category,
            locality: failure.row.locality ?? '',
            errorReason: failure.error,
          });
        }

        setImportProgress({
          processed: Math.min(offset + batch.length, readyRows.length),
          total: readyRows.length,
        });
      }

      const skippedDuplicateCount = counts.duplicate;

      if (!abortedMessage || createdCount > 0) {
        await adminService.logBulkImportAudit({
          action: 'bulk_import_bhopal_businesses',
          targetTable: 'businesses',
          details: {
            file_name: selectedFileName,
            target_status: targetStatus,
            created: createdCount,
            services_created: servicesInsertedCount,
            counters_created: countersInsertedCount,
            products_created: productsInsertedCount,
            osm_forced_unverified: osmForcedUnverifiedCount,
            skipped_duplicates: skippedDuplicateCount,
            failed: failedReportRows.length,
            aborted: Boolean(abortedMessage),
          },
        });
      }

      setSummary({
        mode: 'businesses',
        createdCount,
        servicesInsertedCount,
        countersInsertedCount,
        productsInsertedCount,
        osmForcedUnverifiedCount,
        skippedDuplicateCount,
        failedCount: failedReportRows.length,
        failedReportRows,
      });
      setIsImporting(false);
      return;
    }

    // Localities import flow
    const readyLocalities = parsedLocalities.filter((r) => r.validationStatus === 'ready');
    if (readyLocalities.length === 0) return;

    setIsImporting(true);
    setSummary(null);
    setImportProgress({ processed: 0, total: readyLocalities.length });

    let createdCount = 0;
    let skippedRuntimeCount = 0;
    let abortedMessage: string | null = null;
    const failedReportRows: FailedImportRowReport[] = parsedLocalities
      .filter((r) => r.validationStatus === 'invalid')
      .map((r) => ({
        rowNumber: r.rowNumber,
        name: r.rawName,
        category: 'locality',
        locality: r.city,
        errorReason: r.reason ?? 'Validation failed',
      }));

    for (let offset = 0; offset < readyLocalities.length; offset += BATCH_SIZE) {
      const batch = readyLocalities.slice(offset, offset + BATCH_SIZE);
      const outcome = await adminService.insertLocalitiesBatch(batch);

      if (outcome.fatalError) {
        abortedMessage = outcome.fatalError;
        setImportFatalError(outcome.fatalError);
        break;
      }

      createdCount += outcome.insertedCount;
      skippedRuntimeCount += outcome.skippedCount;

      for (const failure of outcome.failedRows) {
        failedReportRows.push({
          rowNumber: failure.row.rowNumber,
          name: failure.row.name,
          category: 'locality',
          locality: failure.row.city,
          errorReason: failure.error,
        });
      }

      setImportProgress({
        processed: Math.min(offset + batch.length, readyLocalities.length),
        total: readyLocalities.length,
      });
    }

    const skippedDuplicateCount = counts.duplicate + skippedRuntimeCount;

    if (!abortedMessage || createdCount > 0) {
      await adminService.logBulkImportAudit({
        action: 'bulk_import_bhopal_localities',
        targetTable: 'localities',
        details: {
          file_name: selectedFileName,
          created: createdCount,
          skipped_duplicates: skippedDuplicateCount,
          failed: failedReportRows.length,
          aborted: Boolean(abortedMessage),
        },
      });
    }

    if (createdCount > 0) {
      await refreshLocalities();
    }

    setSummary({
      mode: 'localities',
      createdCount,
      servicesInsertedCount: 0,
      countersInsertedCount: 0,
      productsInsertedCount: 0,
      osmForcedUnverifiedCount: 0,
      skippedDuplicateCount,
      failedCount: failedReportRows.length,
      failedReportRows,
    });
    setIsImporting(false);
  };

  const handleDownloadFailedReport = () => {
    if (!summary || summary.failedReportRows.length === 0) return;
    const csv = buildFailedRowsCsv(summary.failedReportRows);
    downloadTextFile(`smartq_failed_${summary.mode}_import.csv`, csv);
  };

  const progressPercent = importProgress
    ? Math.round((importProgress.processed / Math.max(1, importProgress.total)) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Dataset Mode Selector */}
      <section className="sq-glass-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-[var(--sq-border)] pb-4">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
              Bhopal Data Foundation — Admin Bulk Importer
            </h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Idempotently import Bhopal businesses (with services, counters &amp; products) or
              Bhopal localities from CSV or JSON via the admin-verified server API while keeping
              Supabase Row-Level Security enabled.
            </p>
          </div>

          <div
            className="sq-theme-segment inline-flex items-center gap-1 rounded-xl border p-1 shrink-0"
            role="tablist"
            aria-label="Import dataset type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={datasetMode === 'businesses'}
              onClick={() => handleModeSwitch('businesses')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                datasetMode === 'businesses'
                  ? 'sq-btn-primary'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Businesses</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={datasetMode === 'localities'}
              onClick={() => handleModeSwitch('localities')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                datasetMode === 'localities'
                  ? 'sq-btn-primary'
                  : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bhopal Localities</span>
            </button>
          </div>
        </div>

        {/* Server-Side Service-Role & Admin Readiness Banner */}
        {!isCheckingServer && serverStatus && !serverStatus.rlsBypassReady ? (
          <StatusSurface
            tone="error"
            title="Server Bulk Import Key Not Configured"
            description={
              serverStatus.serviceRoleError ??
              serverStatus.error ??
              'SUPABASE_SERVICE_ROLE_KEY is required on the server so admin imports can write while Row-Level Security stays enabled.'
            }
            action={
              <button
                type="button"
                onClick={() => void checkServerReadiness()}
                className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Re-check Server Config</span>
              </button>
            }
          />
        ) : null}

        {!isCheckingServer && serverStatus?.rlsBypassReady ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] px-4 py-3 text-xs text-[var(--sq-success-text)]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Server Import Ready:</strong> Admin role verified and server-side Supabase
                service-role key active (RLS stays enabled; OpenStreetMap rows are always forced to{' '}
                <span className="font-mono">unverified</span>).
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRunServerDryRun(true)}
                disabled={isDryRunning || isImporting}
                className="sq-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>{isDryRunning ? 'Testing...' : 'Test Safe Dry-Run (0 Writes)'}</span>
              </button>
              <button
                type="button"
                onClick={() => void checkServerReadiness()}
                disabled={isCheckingServer}
                className="sq-btn-secondary inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3 py-1 text-xs font-semibold whitespace-nowrap"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Templates Row */}
        <div className="flex flex-wrap items-center gap-2">
          {datasetMode === 'businesses' ? (
            <>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('bhopal_businesses_template.csv', SAMPLE_BUSINESS_CSV_TEMPLATE)
                }
                className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Business CSV Template</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'bhopal_businesses_template.json',
                    SAMPLE_BUSINESS_JSON_TEMPLATE,
                    'application/json;charset=utf-8'
                  )
                }
                className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <FileJson className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Business JSON Template</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'smartq_bhopal_demo_sandbox.json',
                    SAMPLE_DEMO_DATASET_JSON_TEMPLATE,
                    'application/json;charset=utf-8'
                  )
                }
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sq-warn-text)] hover:opacity-90 whitespace-nowrap"
              >
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Demo Sandbox JSON</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() =>
                downloadTextFile('bhopal_localities_template.csv', SAMPLE_LOCALITIES_CSV_TEMPLATE)
              }
              className="sq-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
              <span>Download Bhopal Localities CSV</span>
            </button>
          )}
        </div>

        {/* Options */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {datasetMode === 'businesses' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="import-target-status"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Imported Record Status
              </label>
              <select
                id="import-target-status"
                value={targetStatus}
                onChange={(e) => setTargetStatus(e.target.value as BulkImportTargetStatus)}
                disabled={isImporting}
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              >
                <option value="unverified">unverified (Recommended for review queue)</option>
                <option value="pending">pending</option>
                <option value="verified">verified (visible in discovery)</option>
                <option value="bookable">bookable (visible + live queue booking enabled)</option>
              </select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label
              htmlFor="import-data-source"
              className="block text-xs font-semibold text-[var(--sq-text-strong)]"
            >
              Default Source Attribution (when row omits data_source)
            </label>
            <input
              id="import-data-source"
              type="text"
              value={defaultDataSource}
              onChange={(e) => setDefaultDataSource(e.target.value)}
              disabled={isImporting}
              placeholder={
                datasetMode === 'businesses'
                  ? 'e.g. bhopal_municipal_verified_2026'
                  : 'e.g. bhopal_official_ward_reference'
              }
              className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        {/* Schema Hint & File Picker */}
        <div className="space-y-2.5">
          <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
            {datasetMode === 'businesses' ? (
              <>
                Supported columns:{' '}
                <span className="font-mono text-[11px] text-[var(--sq-text-strong)]">
                  name, category, subcategory, address, locality, ward, city, lat, lng,
                  opening_hours, public_phone, verification_status, data_source, booking_enabled,
                  is_demo, services, counters, products
                </span>
              </>
            ) : (
              <>
                Supported columns:{' '}
                <span className="font-mono text-[11px] text-[var(--sq-text-strong)]">
                  name, slug, ward, city, lat, lng, data_source
                </span>
              </>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,.geojson,text/csv,application/json,application/geo+json"
              onChange={(e) => void handleFileChange(e)}
              disabled={isParsing || isImporting}
              className="sr-only"
              id="bulk-import-file-input"
            />
            <label
              htmlFor="bulk-import-file-input"
              className="sq-btn-primary inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>
                {isParsing
                  ? 'Parsing & Checking Duplicates...'
                  : `Upload ${datasetMode === 'businesses' ? 'Businesses (.CSV / .JSON / .GeoJSON)' : 'Localities (.CSV / .JSON)'}`}
              </span>
            </label>

            {selectedFileName ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--sq-text-strong)]">
                <FileSpreadsheet className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span className="font-mono">{selectedFileName}</span>
              </span>
            ) : null}
          </div>
        </div>

        {isParsing && parseProgress ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--sq-text-muted)]">
              <span>Validating &amp; checking duplicates in chunks...</span>
              <span className="font-mono tabular-nums">
                {parseProgress.processed} / {parseProgress.total}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--sq-surface-muted)] overflow-hidden">
              <div
                className="h-full bg-[var(--sq-accent)] transition-all"
                style={{
                  width: `${Math.round((parseProgress.processed / Math.max(1, parseProgress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {parseError ? (
          <StatusSurface tone="error" title="File parsing or server error" description={parseError} />
        ) : null}

        {importFatalError ? (
          <StatusSurface
            tone="error"
            title="Import aborted due to server configuration or authorization error"
            description={importFatalError}
          />
        ) : null}

        {datasetMode === 'businesses' && (counts.osmCount > 0 || defaultSourceIsOsm) ? (
          <div className="rounded-2xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-4 py-3 text-xs text-[var(--sq-warn-text)]">
            <p className="font-bold">OpenStreetMap Verification Policy Enforced</p>
            <p className="mt-0.5 leading-relaxed opacity-90">
              {counts.osmCount > 0
                ? `${counts.osmCount} OpenStreetMap row${counts.osmCount === 1 ? '' : 's'} detected in this dataset. `
                : 'OpenStreetMap source attribution detected. '}
              Imported OpenStreetMap records are <strong>never</strong> marked as verified or
              bookable — the server automatically saves them with{' '}
              <span className="font-mono">status = unverified</span> and{' '}
              <span className="font-mono">booking_enabled = false</span> until manually reviewed.
            </p>
          </div>
        ) : null}

        {dryRunResult ? (
          dryRunResult.ok ? (
            <div className="sq-pastel-teal rounded-2xl p-4 space-y-3 text-xs text-[var(--sq-text-strong)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                  <span className="font-bold">
                    Server Dry-Run Passed (0 rows written to Supabase)
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--sq-accent)]">
                  Admin Verified · Service-Role Verified · {dryRunResult.databaseExistingCount}{' '}
                  existing rows in DB
                </span>
              </div>
              <p className="font-mono tabular-nums text-[var(--sq-text)]">
                Checked: <strong>{dryRunResult.checkedCount}</strong> · Would Insert:{' '}
                <strong className="text-[var(--sq-success-text)]">{dryRunResult.wouldInsertCount}</strong> · Live
                Duplicates: <strong className="text-[var(--sq-warn-text)]">{dryRunResult.duplicateCount}</strong>{' '}
                · Invalid: <strong className="text-[var(--sq-danger-text)]">{dryRunResult.invalidCount}</strong>
                {dryRunResult.osmForcedUnverifiedCount > 0 ? (
                  <>
                    {' '}
                    · OSM Forced Unverified:{' '}
                    <strong className="text-[var(--sq-warn-text)]">
                      {dryRunResult.osmForcedUnverifiedCount}
                    </strong>
                  </>
                ) : null}
              </p>
              {dryRunResult.samplePreview.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)]">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]">
                        <th className="py-1.5 px-3">Row</th>
                        <th className="py-1.5 px-3">Business</th>
                        <th className="py-1.5 px-3">Source</th>
                        <th className="py-1.5 px-3">Effective Status</th>
                        <th className="py-1.5 px-3">Dry-Run Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--sq-border)]">
                      {dryRunResult.samplePreview.map((sample) => (
                        <tr key={`${sample.rowNumber}-${sample.slug}`}>
                          <td className="py-1.5 px-3 font-mono text-[var(--sq-text-muted)]">
                            {sample.rowNumber}
                          </td>
                          <td className="py-1.5 px-3 font-semibold text-[var(--sq-text-strong)]">
                            {sample.name}
                          </td>
                          <td className="py-1.5 px-3 font-mono text-[var(--sq-text-muted)]">
                            {sample.data_source}
                          </td>
                          <td className="py-1.5 px-3 font-mono">
                            <span className="text-[var(--sq-text-strong)]">{sample.effectiveStatus}</span>
                            <span className="text-[var(--sq-text-muted)]">
                              {' '}
                              · booking={String(sample.booking_enabled)}
                            </span>
                          </td>
                          <td className="py-1.5 px-3">
                            <span className="font-semibold capitalize">{sample.action}</span>
                            {sample.reason ? (
                              <span className="text-[var(--sq-text-muted)]"> — {sample.reason}</span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : (
            <StatusSurface
              tone="error"
              title="Server Dry-Run Failed"
              description={dryRunResult.error ?? 'Unable to complete server dry-run check.'}
            />
          )
        ) : null}
      </section>

      {/* Step 2: Dry-Run Preview & Idempotent Import Execution */}
      {activeRows.length > 0 ? (
        <section className="sq-glass-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                Dry-Run Validation Preview ({datasetMode === 'businesses' ? 'Businesses' : 'Localities'})
              </h3>
              <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                Idempotent server-side import: duplicate rows matching existing Supabase records are
                safely skipped on re-import.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {datasetMode === 'businesses' ? (
                <button
                  type="button"
                  onClick={() => void handleRunServerDryRun(false)}
                  disabled={isDryRunning || isImporting || !serverReadyForImport}
                  className="sq-btn-secondary inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                  <span>
                    {isDryRunning ? 'Running Server Dry-Run...' : 'Run Safe Server Dry-Run'}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void handleRunImport()}
                disabled={isImporting || isDryRunning || counts.ready === 0 || !serverReadyForImport}
                className="sq-btn-primary inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isImporting
                    ? 'Importing Batches...'
                    : `Import ${counts.ready} Valid Row${counts.ready === 1 ? '' : 's'}`}
                </span>
              </button>
            </div>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--sq-border)] border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)]">
            <div className="p-4">
              <dt className="text-xs text-[var(--sq-text-muted)]">Total Parsed</dt>
              <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[var(--sq-text-strong)]">
                {counts.total}
              </dd>
            </div>
            <div className="p-4">
              <dt className="text-xs text-[var(--sq-text-muted)]">Ready to Import</dt>
              <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[var(--sq-success-text)]">
                {counts.ready}
              </dd>
            </div>
            <div className="p-4">
              <dt className="text-xs text-[var(--sq-text-muted)]">Duplicate Skipped</dt>
              <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[var(--sq-warn-text)]">
                {counts.duplicate}
              </dd>
            </div>
            <div className="p-4">
              <dt className="text-xs text-[var(--sq-text-muted)]">Validation Errors</dt>
              <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[var(--sq-danger-text)]">
                {counts.invalid}
              </dd>
            </div>
          </dl>

          {importProgress ? (
            <div className="px-5 py-4 border-b border-[var(--sq-border)] space-y-2 bg-[var(--sq-surface)]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--sq-text-strong)]">
                  {isImporting
                    ? 'Inserting validated batches into Supabase...'
                    : 'Batch import finished'}
                </span>
                <span className="font-mono tabular-nums text-[var(--sq-text-muted)]">
                  {importProgress.processed} / {importProgress.total} ({progressPercent}%)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[var(--sq-surface-muted)] overflow-hidden">
                <div
                  className="h-full bg-[var(--sq-accent)] transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          ) : null}

          {summary ? (
            <div className="px-5 py-4 border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 text-xs">
                <p className="text-sm font-bold text-[var(--sq-text-strong)]">Import Summary</p>
                <p className="font-mono tabular-nums text-[var(--sq-text)]">
                  Created: <strong className="text-[var(--sq-success-text)]">{summary.createdCount}</strong>
                  {summary.mode === 'businesses' &&
                  (summary.servicesInsertedCount > 0 ||
                    summary.countersInsertedCount > 0 ||
                    summary.productsInsertedCount > 0) ? (
                    <>
                      {' '}
                      (Services: <strong>{summary.servicesInsertedCount}</strong>, Counters:{' '}
                      <strong>{summary.countersInsertedCount}</strong>, Products:{' '}
                      <strong>{summary.productsInsertedCount}</strong>)
                    </>
                  ) : null}
                  {summary.mode === 'businesses' && summary.osmForcedUnverifiedCount > 0 ? (
                    <>
                      {' '}
                      · OSM Unverified:{' '}
                      <strong className="text-[var(--sq-warn-text)]">{summary.osmForcedUnverifiedCount}</strong>
                    </>
                  ) : null}{' '}
                  · Skipped Duplicates:{' '}
                  <strong className="text-[var(--sq-warn-text)]">{summary.skippedDuplicateCount}</strong> ·
                  Failed: <strong className="text-[var(--sq-danger-text)]">{summary.failedCount}</strong>
                </p>
              </div>

              {summary.failedReportRows.length > 0 ? (
                <button
                  type="button"
                  onClick={handleDownloadFailedReport}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--sq-danger-border)] bg-[var(--sq-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sq-danger-text)] hover:bg-[var(--sq-danger-bg)] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Failed Rows CSV ({summary.failedReportRows.length})</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Filter tabs */}
          <div className="px-5 py-3 border-b border-[var(--sq-border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${counts.total})` },
                  { id: 'ready', label: `Ready (${counts.ready})` },
                  { id: 'duplicate', label: `Duplicates (${counts.duplicate})` },
                  { id: 'invalid', label: `Invalid (${counts.invalid})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewFilter(tab.id)}
                  className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-semibold transition-all whitespace-nowrap ${
                    previewFilter === tab.id
                      ? 'sq-btn-primary'
                      : 'text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface-soft)] hover:text-[var(--sq-text-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-[var(--sq-text-muted)]">
              Showing up to {PREVIEW_LIMIT} rows in preview table
            </span>
          </div>

          <div className="overflow-x-auto">
            {datasetMode === 'businesses' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                    <th className="py-2.5 px-4">Row</th>
                    <th className="py-2.5 px-4">Business &amp; Source</th>
                    <th className="py-2.5 px-4">Category &amp; Linked Data</th>
                    <th className="py-2.5 px-4">Locality / Coords</th>
                    <th className="py-2.5 px-4">Status &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sq-border)] text-xs">
                  {previewBusinesses.map((row) => (
                    <tr key={`${row.rowNumber}-${row.slug}`} className="hover:bg-[var(--sq-surface-soft)]">
                      <td className="py-3 px-4 font-mono tabular-nums text-[var(--sq-text-muted)]">
                        {row.rowNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--sq-text-strong)] flex flex-wrap items-center gap-1.5">
                          <span>{row.name || '—'}</span>
                          {row.is_demo ? (
                            <span className="text-[10px] font-bold text-[var(--sq-warn-text)] uppercase">
                              [Demo]
                            </span>
                          ) : null}
                          {row.is_osm ? (
                            <span className="text-[10px] font-bold text-[var(--sq-accent)] uppercase">
                              [OSM · Unverified]
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--sq-text-muted)]">
                          {row.slug || '—'} · src: {row.data_source}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[var(--sq-text)]">
                        <div>{row.rawCategory ? formatCategoryLabel(row.category) : '—'}</div>
                        {row.services.length > 0 ||
                        row.counters.length > 0 ||
                        row.products.length > 0 ? (
                          <div className="font-mono text-[11px] text-[var(--sq-accent)] mt-0.5">
                            Services: {row.services.length} · Counters: {row.counters.length} ·
                            Products: {row.products.length}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-[var(--sq-text)]">
                        <div>
                          {[row.locality, row.ward ? `Ward ${row.ward}` : null]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--sq-text-muted)]">
                          {row.lat !== null && row.lng !== null
                            ? `${row.lat.toFixed(4)}, ${row.lng.toFixed(4)}`
                            : 'No coordinates'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold capitalize ${
                            row.validationStatus === 'ready'
                              ? 'text-[var(--sq-success-text)]'
                              : row.validationStatus === 'duplicate'
                                ? 'text-[var(--sq-warn-text)]'
                                : 'text-[var(--sq-danger-text)]'
                          }`}
                        >
                          {row.validationStatus}
                        </span>
                        {row.reason ? (
                          <p className="text-[11px] text-[var(--sq-text-muted)] mt-0.5">{row.reason}</p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-muted)]">
                    <th className="py-2.5 px-4">Row</th>
                    <th className="py-2.5 px-4">Locality Name &amp; Slug</th>
                    <th className="py-2.5 px-4">Ward / City</th>
                    <th className="py-2.5 px-4">Coordinates</th>
                    <th className="py-2.5 px-4">Status &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sq-border)] text-xs">
                  {previewLocalities.map((row) => (
                    <tr key={`${row.rowNumber}-${row.slug}`} className="hover:bg-[var(--sq-surface-soft)]">
                      <td className="py-3 px-4 font-mono tabular-nums text-[var(--sq-text-muted)]">
                        {row.rowNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--sq-text-strong)]">
                          {row.name || '—'}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--sq-text-muted)]">
                          {row.slug || '—'} · src: {row.data_source}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[var(--sq-text)]">
                        {[row.ward ? `Ward ${row.ward}` : null, row.city]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[var(--sq-text-muted)]">
                        {row.lat !== null && row.lng !== null
                          ? `${row.lat.toFixed(4)}, ${row.lng.toFixed(4)}`
                          : 'Not set'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold capitalize ${
                            row.validationStatus === 'ready'
                              ? 'text-[var(--sq-success-text)]'
                              : row.validationStatus === 'duplicate'
                                ? 'text-[var(--sq-warn-text)]'
                                : 'text-[var(--sq-danger-text)]'
                          }`}
                        >
                          {row.validationStatus}
                        </span>
                        {row.reason ? (
                          <p className="text-[11px] text-[var(--sq-text-muted)] mt-0.5">{row.reason}</p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
