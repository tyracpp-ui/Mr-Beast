import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Layers, LocateFixed, Maximize2, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  evaluateOpenNowIst,
  isVerifiedBhopalCoordinate,
} from '../lib/businessQualityEngine';
import { formatCategoryLabel } from '../lib/categories';
import {
  BHOPAL_CENTER,
  GeolocationRequestError,
  formatDistanceKm,
  requestBrowserGeolocation,
  type Coordinates,
  type GeolocationErrorCode,
  type RadiusOptionValue,
} from '../lib/location';
import { isPublicDirectorySourceLike } from '../lib/osmSafety';
import type { RankedBusinessItem } from '../lib/ranking';
import { isOsmUnverifiedBusiness } from '../services/businessService';

type MapTileStyle = 'osm' | 'voyager' | 'dark';

interface TileProviderConfig {
  id: MapTileStyle;
  label: string;
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
}

const TILE_PROVIDERS: Record<MapTileStyle, TileProviderConfig> = {
  osm: {
    id: 'osm',
    label: 'Street',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    subdomains: 'abc',
    maxZoom: 19,
  },
  voyager: {
    id: 'voyager',
    label: 'Light',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  },
  dark: {
    id: 'dark',
    label: 'Dark',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  },
};

interface BhopalServiceMapProps {
  businesses: RankedBusinessItem[];
  center?: Coordinates | null;
  radiusKm?: RadiusOptionValue;
  heightClassName?: string;
  singlePinMode?: boolean;
  isLoading?: boolean;
  onUserLocated?: (coords: Coordinates) => void;
}

type PinVariant = 'user' | 'recommended' | 'verified' | 'map_listing';

function createPinIcon(variant: PinVariant): L.DivIcon {
  const styles =
    variant === 'user'
      ? 'width:16px;height:16px;border-radius:9999px;background:#10b981;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(16,185,129,0.28),0 2px 8px rgba(0,0,0,0.45);'
      : variant === 'recommended'
        ? 'width:18px;height:18px;border-radius:9999px;background:#34d399;border:2.5px solid #fbbf24;box-shadow:0 2px 10px rgba(16,185,129,0.55);'
        : variant === 'verified'
          ? 'width:15px;height:15px;border-radius:9999px;background:#8b5cf6;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(139,92,246,0.5);'
          : 'width:13px;height:13px;border-radius:9999px;background:#38bdf8;border:2px solid #0f172a;box-shadow:0 2px 6px rgba(15,23,42,0.45);';

  const size = variant === 'recommended' ? 18 : variant === 'user' ? 16 : variant === 'verified' ? 15 : 13;
  return L.divIcon({
    className: 'smartq-map-marker',
    html: `<div style="${styles}"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -Math.round(size / 2) - 4],
  });
}

function getProfilePath(business: RankedBusinessItem): string {
  return business.slug
    ? `/shop/${encodeURIComponent(business.slug)}`
    : `/business-profile/${encodeURIComponent(business.id)}`;
}

export function BhopalServiceMap({
  businesses,
  center,
  radiusKm = null,
  heightClassName = 'h-[420px] sm:h-[520px]',
  singlePinMode = false,
  isLoading = false,
  onUserLocated,
}: BhopalServiceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const lastBoundsRef = useRef<L.LatLngBounds | null>(null);
  const tileErrorCountRef = useRef(0);
  const navigate = useNavigate();

  const [tileStyle, setTileStyle] = useState<MapTileStyle>('voyager');
  const [tileWarning, setTileWarning] = useState<string | null>(null);
  const [tileFailed, setTileFailed] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [geoErrorCode, setGeoErrorCode] = useState<GeolocationErrorCode | null>(null);
  const [liveUserCoords, setLiveUserCoords] = useState<Coordinates | null>(null);

  const mappableBusinesses = useMemo(
    () => businesses.filter((b) => isVerifiedBhopalCoordinate(b.lat, b.lng)),
    [businesses]
  );

  const unmappedCount = Math.max(0, businesses.length - mappableBusinesses.length);
  const verifiedMappedCount = useMemo(
    () => mappableBusinesses.filter((b) => b.is_verified && !isOsmUnverifiedBusiness(b)).length,
    [mappableBusinesses]
  );
  const mapListingCount = mappableBusinesses.length - verifiedMappedCount;

  const effectiveCenter = liveUserCoords ?? center ?? null;

  // Initialize Leaflet map instance
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = effectiveCenter ?? BHOPAL_CENTER;
    const map = L.map(containerRef.current, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: singlePinMode ? 15 : 12,
      scrollWheelZoom: true,
      zoomControl: true,
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
    };
  }, [singlePinMode]);

  // Attach / switch tile layer with automatic fallback if a provider fails
  const attachTileLayer = useCallback((style: MapTileStyle) => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    tileErrorCountRef.current = 0;
    setTileFailed(false);

    const cfg = TILE_PROVIDERS[style];
    const layer = L.tileLayer(cfg.url, {
      maxZoom: cfg.maxZoom,
      subdomains: cfg.subdomains ?? 'abc',
      attribution: cfg.attribution,
      crossOrigin: true,
    });

    layer.on('tileerror', () => {
      tileErrorCountRef.current += 1;
      if (tileErrorCountRef.current >= 3) {
        if (style === 'voyager') {
          setTileWarning('Switched to OpenStreetMap Street tiles automatically.');
          setTileStyle('osm');
        } else if (style === 'osm') {
          setTileWarning('Map tiles are slow or unavailable on this network. Markers remain active.');
          setTileFailed(true);
        } else {
          setTileWarning('Switched to Light tiles automatically.');
          setTileStyle('voyager');
        }
      }
    });

    layer.on('load', () => {
      setTileFailed(false);
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, []);

  useEffect(() => {
    attachTileLayer(tileStyle);
  }, [tileStyle, attachTileLayer]);

  // Render markers, search radius circle, and fit viewport
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const activeCenter = effectiveCenter ?? BHOPAL_CENTER;
    const boundsPoints: L.LatLngExpression[] = [];

    if (!singlePinMode && effectiveCenter) {
      const userMarker = L.marker([effectiveCenter.lat, effectiveCenter.lng], {
        icon: createPinIcon('user'),
        title: liveUserCoords ? 'Your Live GPS Location' : 'Selected Area Center',
        zIndexOffset: 500,
      });
      userMarker.bindTooltip(liveUserCoords ? 'Your location' : 'Selected area', {
        direction: 'top',
        offset: [0, -10],
      });
      userMarker.addTo(group);
      boundsPoints.push([effectiveCenter.lat, effectiveCenter.lng]);

      if (typeof radiusKm === 'number' && radiusKm > 0) {
        L.circle([effectiveCenter.lat, effectiveCenter.lng], {
          radius: radiusKm * 1000,
          color: '#8b5cf6',
          weight: 1.5,
          dashArray: '6 4',
          fillColor: '#8b5cf6',
          fillOpacity: 0.08,
        }).addTo(group);
      }
    }

    for (const business of mappableBusinesses) {
      const lat = business.lat as number;
      const lng = business.lng as number;
      const isRecommended = Boolean(business.ranking?.isRecommended);
      const isMapListing = isOsmUnverifiedBusiness(business);
      const isPublicDirectory =
        !business.is_verified && isPublicDirectorySourceLike(business);

      const variant: PinVariant = isRecommended && !isMapListing && !isPublicDirectory
        ? 'recommended'
        : business.is_verified && !isMapListing
          ? 'verified'
          : 'map_listing';

      const marker = L.marker([lat, lng], {
        icon: createPinIcon(variant),
        title: business.name,
        zIndexOffset: variant === 'recommended' ? 300 : variant === 'verified' ? 200 : 100,
      });

      // Strictly DOM APIs (textContent) for XSS-safe popup rendering
      const popupRoot = document.createElement('div');
      popupRoot.style.minWidth = '210px';
      popupRoot.style.maxWidth = '265px';
      popupRoot.style.fontFamily = 'Plus Jakarta Sans, system-ui, sans-serif';

      const titleEl = document.createElement('div');
      titleEl.textContent = business.name;
      titleEl.style.fontWeight = '700';
      titleEl.style.fontSize = '13px';
      titleEl.style.color = '#111827';
      titleEl.style.lineHeight = '1.3';
      popupRoot.appendChild(titleEl);

      const metaParts = [
        formatCategoryLabel(business.category),
        business.is_verified && !isMapListing
          ? 'Verified Partner'
          : isPublicDirectory
            ? 'Unverified Directory'
            : 'Map Listing',
      ];
      const formattedDist = formatDistanceKm(business.distanceKm);
      if (formattedDist) {
        metaParts.push(formattedDist);
      }

      const metaEl = document.createElement('div');
      metaEl.textContent = metaParts.join(' · ');
      metaEl.style.fontSize = '11.5px';
      metaEl.style.color = '#4b5563';
      metaEl.style.marginTop = '4px';
      popupRoot.appendChild(metaEl);

      const localityText = [business.locality, business.pin_code, business.address]
        .filter(Boolean)
        .join(' — ');
      if (localityText) {
        const addrEl = document.createElement('div');
        addrEl.textContent = localityText.length > 96 ? `${localityText.slice(0, 93)}...` : localityText;
        addrEl.style.fontSize = '11px';
        addrEl.style.color = '#6b7280';
        addrEl.style.marginTop = '3px';
        popupRoot.appendChild(addrEl);
      }

      if (business.opening_hours_verified && business.operating_hours?.length) {
        const openNow = evaluateOpenNowIst(business.operating_hours);
        const hrsEl = document.createElement('div');
        hrsEl.textContent = openNow.label;
        hrsEl.style.fontSize = '11px';
        hrsEl.style.fontWeight = '600';
        hrsEl.style.color =
          openNow.status === 'open'
            ? '#059669'
            : openNow.status === 'break'
              ? '#b45309'
              : '#6b7280';
        hrsEl.style.marginTop = '4px';
        popupRoot.appendChild(hrsEl);
      }

      if (business.average_rating !== null && business.review_count > 0) {
        const ratingEl = document.createElement('div');
        ratingEl.textContent = `★ ${business.average_rating.toFixed(1)} (${business.review_count} ${
          business.review_count === 1 ? 'review' : 'reviews'
        })`;
        ratingEl.style.fontSize = '11px';
        ratingEl.style.fontWeight = '600';
        ratingEl.style.color = '#b45309';
        ratingEl.style.marginTop = '4px';
        popupRoot.appendChild(ratingEl);
      }

      if (isRecommended && !isMapListing && !isPublicDirectory) {
        const recEl = document.createElement('div');
        recEl.textContent = 'SmartQ Recommended';
        recEl.style.fontSize = '11px';
        recEl.style.fontWeight = '700';
        recEl.style.color = '#059669';
        recEl.style.marginTop = '4px';
        popupRoot.appendChild(recEl);
      } else if (isMapListing || isPublicDirectory || !business.supports_smartq_booking) {
        const noteEl = document.createElement('div');
        noteEl.textContent = isPublicDirectory
          ? 'Booking disabled · Unverified directory listing'
          : 'Booking disabled · Map discovery only';
        noteEl.style.fontSize = '10.5px';
        noteEl.style.color = '#6b7280';
        noteEl.style.marginTop = '4px';
        popupRoot.appendChild(noteEl);
      }

      const actionRow = document.createElement('div');
      actionRow.style.display = 'flex';
      actionRow.style.alignItems = 'center';
      actionRow.style.gap = '8px';
      actionRow.style.marginTop = '9px';

      if (!singlePinMode) {
        const linkBtn = document.createElement('button');
        linkBtn.type = 'button';
        linkBtn.textContent = 'View Profile';
        linkBtn.style.padding = '6px 12px';
        linkBtn.style.fontSize = '11.5px';
        linkBtn.style.fontWeight = '600';
        linkBtn.style.color = '#ffffff';
        linkBtn.style.backgroundColor = '#6d28d9';
        linkBtn.style.border = 'none';
        linkBtn.style.borderRadius = '8px';
        linkBtn.style.cursor = 'pointer';
        linkBtn.addEventListener('click', () => {
          navigate(getProfilePath(business));
        });
        actionRow.appendChild(linkBtn);
      }

      const dirLink = document.createElement('a');
      dirLink.href = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(
        lat.toFixed(6)
      )}&mlon=${encodeURIComponent(lng.toFixed(6))}#map=16/${encodeURIComponent(
        lat.toFixed(6)
      )}/${encodeURIComponent(lng.toFixed(6))}`;
      dirLink.target = '_blank';
      dirLink.rel = 'noopener noreferrer';
      dirLink.textContent = 'Directions ↗';
      dirLink.style.fontSize = '11.5px';
      dirLink.style.fontWeight = '600';
      dirLink.style.color = '#059669';
      dirLink.style.textDecoration = 'none';
      actionRow.appendChild(dirLink);

      popupRoot.appendChild(actionRow);

      marker.bindPopup(popupRoot);
      marker.addTo(group);
      boundsPoints.push([lat, lng]);
    }

    if (singlePinMode && mappableBusinesses.length === 1) {
      map.setView([mappableBusinesses[0].lat as number, mappableBusinesses[0].lng as number], 15);
      lastBoundsRef.current = null;
    } else if (boundsPoints.length > 1) {
      const bounds = L.latLngBounds(boundsPoints);
      lastBoundsRef.current = bounds;
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    } else if (boundsPoints.length === 1) {
      lastBoundsRef.current = null;
      map.setView(boundsPoints[0], 14);
    } else {
      lastBoundsRef.current = null;
      map.setView([activeCenter.lat, activeCenter.lng], 12);
    }

    map.invalidateSize();
  }, [mappableBusinesses, effectiveCenter, liveUserCoords, radiusKm, singlePinMode, navigate]);

  const handleLocateMe = async () => {
    if (isLocating) return;
    setIsLocating(true);
    setGeoMessage(null);
    setGeoErrorCode(null);
    try {
      const coords = await requestBrowserGeolocation();
      setLiveUserCoords(coords);
      onUserLocated?.(coords);
      mapRef.current?.setView([coords.lat, coords.lng], 14, { animate: true });
    } catch (err) {
      if (err instanceof GeolocationRequestError) {
        setGeoErrorCode(err.code);
        setGeoMessage(err.message);
      } else {
        setGeoErrorCode('unknown');
        setGeoMessage(
          err instanceof Error
            ? err.message
            : 'Location permission was denied. Enable Location in browser settings or choose a Bhopal area manually.'
        );
      }
      const fallbackCenter = effectiveCenter ?? BHOPAL_CENTER;
      mapRef.current?.setView([fallbackCenter.lat, fallbackCenter.lng], 12, { animate: true });
    } finally {
      setIsLocating(false);
    }
  };

  const handleFitMarkers = () => {
    const map = mapRef.current;
    if (!map) return;
    if (lastBoundsRef.current) {
      map.fitBounds(lastBoundsRef.current, { padding: [40, 40], maxZoom: 15, animate: true });
    } else if (mappableBusinesses.length === 1) {
      map.setView(
        [mappableBusinesses[0].lat as number, mappableBusinesses[0].lng as number],
        15,
        { animate: true }
      );
    } else {
      const target = effectiveCenter ?? BHOPAL_CENTER;
      map.setView([target.lat, target.lng], 12, { animate: true });
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] overflow-hidden shadow-xs">
      {/* Interactive Map Controls Bar */}
      {!singlePinMode ? (
        <div className="px-3.5 py-2.5 border-b border-[var(--sq-border)] bg-[var(--sq-surface-soft)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleLocateMe()}
              disabled={isLocating}
              className="sq-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              aria-label="Center map on my current GPS location"
            >
              {liveUserCoords ? (
                <LocateFixed className="h-3.5 w-3.5 text-[var(--sq-accent-2)]" aria-hidden="true" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isLocating ? 'Locating...' : 'My Location'}</span>
            </button>

            <button
              type="button"
              onClick={handleFitMarkers}
              className="sq-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
              aria-label="Fit all visible markers in map view"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Fit All</span>
            </button>
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--sq-border-subtle)] bg-[var(--sq-surface)] p-0.5"
            role="group"
            aria-label="Map tile style"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--sq-text-subtle)] ml-2 mr-1" aria-hidden="true" />
            {(Object.keys(TILE_PROVIDERS) as MapTileStyle[]).map((styleId) => {
              const active = tileStyle === styleId;
              return (
                <button
                  key={styleId}
                  type="button"
                  onClick={() => {
                    setTileWarning(null);
                    setTileStyle(styleId);
                  }}
                  aria-pressed={active}
                  className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'sq-btn-primary'
                      : 'text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
                  }`}
                >
                  {TILE_PROVIDERS[styleId].label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Geolocation Notice */}
      {geoMessage ? (
        <div
          role="alert"
          className="px-3.5 py-2 border-b border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-xs text-[var(--sq-warn-text)] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="leading-relaxed">{geoMessage}</span>
          <div className="flex items-center gap-2 shrink-0">
            {geoErrorCode !== 'unsupported' ? (
              <button
                type="button"
                onClick={() => void handleLocateMe()}
                disabled={isLocating}
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 disabled:opacity-60 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>{isLocating ? 'Retrying...' : 'Retry'}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setGeoMessage(null);
                setGeoErrorCode(null);
              }}
              aria-label="Dismiss location notice"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Tile Status Notice */}
      {tileWarning ? (
        <div className="px-3.5 py-2 border-b border-[var(--sq-border)] bg-[var(--sq-warn-bg)] text-xs text-[var(--sq-warn-text)] flex flex-wrap items-center justify-between gap-2">
          <span>{tileWarning}</span>
          {tileFailed ? (
            <button
              type="button"
              onClick={() => {
                setTileWarning(null);
                attachTileLayer(tileStyle);
              }}
              className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry tiles
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Map Canvas with Loading / Empty Overlays */}
      <div className="relative">
        <div
          ref={containerRef}
          className={`w-full ${heightClassName} z-0`}
          aria-label="Bhopal Live Service Map"
        />

        {isLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center bg-black/35 backdrop-blur-[2px]"
          >
            <div className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--sq-text-strong)] shadow-lg">
              Loading mapped Bhopal businesses...
            </div>
          </div>
        ) : !singlePinMode && mappableBusinesses.length === 0 ? (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 z-[450] flex justify-center">
            <div className="rounded-xl border border-[var(--sq-border)] bg-[var(--sq-surface)]/95 px-4 py-2.5 text-xs text-[var(--sq-text-muted)] shadow-lg backdrop-blur-md">
              No businesses with map coordinates matched the active filter. Try expanding radius or resetting filters.
            </div>
          </div>
        ) : null}
      </div>

      {/* Legend & Accurate Counts Footer */}
      {!singlePinMode ? (
        <div className="px-4 py-2.5 border-t border-[var(--sq-border)] bg-[var(--sq-surface-soft)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--sq-text-muted)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-mono tabular-nums font-semibold text-[var(--sq-text)]">
              {mappableBusinesses.length} verified map pin{mappableBusinesses.length === 1 ? '' : 's'}
              {unmappedCount > 0
                ? ` · ${unmappedCount} omitted until branch coordinates are verified`
                : ''}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#8b5cf6] border border-white inline-block" aria-hidden="true" />
              Verified ({verifiedMappedCount})
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#38bdf8] border border-slate-900 inline-block" aria-hidden="true" />
              Map Listing ({mapListingCount})
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10b981] border border-white inline-block" aria-hidden="true" />
              Your Area
            </span>
          </div>
          <span className="text-[11px]">Map data &copy; OpenStreetMap &amp; CARTO</span>
        </div>
      ) : null}
    </div>
  );
}
