import { Bookmark, BookmarkCheck, Crosshair, Home, MapPin, RotateCcw, X } from 'lucide-react';
import { useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLocationContext } from '../contexts/LocationContext';
import { useSavedItems } from '../lib/favorites';

interface LocationSelectorProps {
  compact?: boolean;
}

export function LocationSelector({ compact = false }: LocationSelectorProps) {
  const { user } = useAuth();
  const {
    location,
    localities,
    savedProfileLocation,
    isDetectingGps,
    gpsError,
    gpsPermissionState,
    selectLocality,
    selectCustomLocation,
    detectGpsLocation,
    useSavedProfileLocation,
    clearGpsError,
  } = useLocationContext();
  const localitySelectRef = useRef<HTMLSelectElement | null>(null);

  const { savedLocations, saveLocationPreset, removeSavedLocation } = useSavedItems(user?.id);

  const isCurrentSaved = Boolean(
    location.coords &&
      savedLocations.some(
        (preset) => preset.label.toLowerCase() === location.label.trim().toLowerCase()
      )
  );

  const handleSaveCurrentLocation = () => {
    if (!location.coords) return;
    saveLocationPreset({
      label: location.label,
      lat: location.coords.lat,
      lng: location.coords.lng,
      localityId: location.localityId,
    });
  };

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
            ref={localitySelectRef}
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

          {location.coords ? (
            <button
              type="button"
              onClick={handleSaveCurrentLocation}
              aria-pressed={isCurrentSaved}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              title="Save active location for quick switching"
            >
              {isCurrentSaved ? (
                <BookmarkCheck className="h-4 w-4 shrink-0 text-[var(--sq-accent-2)]" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{isCurrentSaved ? 'Saved' : 'Save Area'}</span>
            </button>
          ) : null}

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

      {/* Saved Location Quick-Switch Presets */}
      {savedLocations.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--sq-border-subtle)]">
          <span className="text-[11px] font-semibold text-[var(--sq-text-subtle)] mr-1">
            Saved Areas:
          </span>
          {savedLocations.map((preset) => {
            const isActive =
              preset.label.toLowerCase() === location.label.trim().toLowerCase();
            return (
              <div
                key={preset.id}
                className={`inline-flex items-center rounded-xl border text-xs transition-colors ${
                  isActive
                    ? 'border-[var(--sq-accent-border)] bg-[var(--sq-accent-soft)] text-[var(--sq-text-strong)]'
                    : 'border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    selectCustomLocation({
                      label: preset.label,
                      coords: { lat: preset.lat, lng: preset.lng },
                      localityId: preset.localityId,
                    })
                  }
                  className="px-2.5 py-1 font-semibold hover:text-[var(--sq-text-strong)] cursor-pointer"
                >
                  {preset.label}
                </button>
                <button
                  type="button"
                  onClick={() => removeSavedLocation(preset.id)}
                  aria-label={`Remove saved location ${preset.label}`}
                  className="pr-2 pl-0.5 py-1 text-[var(--sq-text-subtle)] hover:text-[var(--sq-danger-text)] cursor-pointer"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {gpsError ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--sq-warn-text)] flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="leading-relaxed">{gpsError}</p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {gpsPermissionState !== 'unsupported' ? (
              <button
                type="button"
                onClick={() => void detectGpsLocation()}
                disabled={isDetectingGps}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--sq-warn-border)] bg-[var(--sq-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sq-text-strong)] hover:border-[var(--sq-accent)] disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{isDetectingGps ? 'Retrying...' : 'Retry GPS'}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                clearGpsError();
                localitySelectRef.current?.focus();
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--sq-warn-border)] bg-[var(--sq-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sq-text-strong)] hover:border-[var(--sq-accent)] whitespace-nowrap cursor-pointer"
            >
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Choose Area</span>
            </button>
            <button
              type="button"
              onClick={clearGpsError}
              aria-label="Dismiss location notice"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--sq-warn-text)] hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
