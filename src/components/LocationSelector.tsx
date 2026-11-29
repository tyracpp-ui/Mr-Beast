import { Crosshair, Home, MapPin } from 'lucide-react';
import { useLocationContext } from '../contexts/LocationContext';

interface LocationSelectorProps {
  compact?: boolean;
}

export function LocationSelector({ compact = false }: LocationSelectorProps) {
  const {
    location,
    localities,
    savedProfileLocation,
    isDetectingGps,
    gpsError,
    selectLocality,
    detectGpsLocation,
    useSavedProfileLocation,
  } = useLocationContext();

  return (
    <div
      className={`sq-glass-card ${compact ? 'p-4' : 'p-4 sm:p-5'} space-y-3`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl sq-pastel-peach border text-[var(--sq-accent)]"
            aria-hidden="true"
          >
            <MapPin className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--sq-text-subtle)]">Active Area (Bhopal)</p>
            <p className="text-sm font-bold text-[var(--sq-text-strong)] truncate">
              {location.label}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="bhopal-locality-select" className="sr-only">
            Select Bhopal locality
          </label>
          <select
            id="bhopal-locality-select"
            value={location.localityId ?? ''}
            onChange={(e) => {
              if (e.target.value) {
                selectLocality(e.target.value);
              }
            }}
            className="sq-input min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 text-sm font-medium max-w-full"
          >
            {location.source !== 'locality' ? (
              <option value="" disabled>
                {location.source === 'gps' ? 'Using GPS location' : 'Using saved address'}
              </option>
            ) : null}
            {localities.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void detectGpsLocation()}
            disabled={isDetectingGps}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] disabled:opacity-60 cursor-pointer ${
              location.source === 'gps'
                ? 'sq-btn-primary'
                : 'sq-btn-secondary'
            }`}
          >
            <Crosshair className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isDetectingGps ? 'Detecting...' : 'Use GPS'}</span>
          </button>

          {savedProfileLocation ? (
            <button
              type="button"
              onClick={useSavedProfileLocation}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sq-accent)] cursor-pointer ${
                location.source === 'profile'
                  ? 'sq-btn-primary'
                  : 'sq-btn-secondary'
              }`}
            >
              <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Saved Address</span>
            </button>
          ) : null}
        </div>
      </div>

      {gpsError ? (
        <p role="alert" className="text-xs font-medium text-[var(--sq-danger-text)]">
          {gpsError}
        </p>
      ) : null}
    </div>
  );
}
