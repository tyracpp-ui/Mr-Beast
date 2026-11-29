import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatCategoryLabel } from '../lib/categories';
import {
  BHOPAL_CENTER,
  formatDistanceKm,
  hasValidCoordinates,
  type Coordinates,
  type RadiusOptionValue,
} from '../lib/location';
import type { RankedBusinessItem } from '../lib/ranking';

interface BhopalServiceMapProps {
  businesses: RankedBusinessItem[];
  center?: Coordinates | null;
  radiusKm?: RadiusOptionValue;
  heightClassName?: string;
  singlePinMode?: boolean;
}

function createPinIcon(variant: 'default' | 'recommended' | 'user'): L.DivIcon {
  const styles =
    variant === 'user'
      ? 'width:14px;height:14px;border-radius:9999px;background:#287A55;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(16,46,42,0.45);'
      : variant === 'recommended'
        ? 'width:17px;height:17px;border-radius:9999px;background:#102E2A;border:2.5px solid #C99B52;box-shadow:0 2px 8px rgba(16,46,42,0.45);'
        : 'width:14px;height:14px;border-radius:9999px;background:#193B55;border:2.5px solid #ffffff;box-shadow:0 2px 5px rgba(25,59,85,0.4);';

  return L.divIcon({
    className: 'smartq-map-marker',
    html: `<div style="${styles}"></div>`,
    iconSize: variant === 'recommended' ? [17, 17] : [14, 14],
    iconAnchor: variant === 'recommended' ? [8.5, 8.5] : [7, 7],
    popupAnchor: [0, -10],
  });
}

function getProfilePath(business: RankedBusinessItem): string {
  return business.slug ? `/shop/${encodeURIComponent(business.slug)}` : `/business-profile/${encodeURIComponent(business.id)}`;
}

export function BhopalServiceMap({
  businesses,
  center,
  radiusKm = null,
  heightClassName = 'h-[420px] sm:h-[480px]',
  singlePinMode = false,
}: BhopalServiceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const navigate = useNavigate();

  const mappableBusinesses = useMemo(
    () => businesses.filter((b) => hasValidCoordinates(b.lat, b.lng)),
    [businesses]
  );

  const unmappedCount = businesses.length - mappableBusinesses.length;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = center ?? BHOPAL_CENTER;
    const map = L.map(containerRef.current, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: singlePinMode ? 15 : 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 100);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [singlePinMode]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const activeCenter = center ?? BHOPAL_CENTER;
    const boundsPoints: L.LatLngExpression[] = [];

    if (!singlePinMode && center) {
      const userMarker = L.marker([center.lat, center.lng], {
        icon: createPinIcon('user'),
        title: 'Selected Location',
      });
      userMarker.bindTooltip('Selected location', { direction: 'top', offset: [0, -8] });
      userMarker.addTo(group);
      boundsPoints.push([center.lat, center.lng]);

      if (typeof radiusKm === 'number' && radiusKm > 0) {
        L.circle([center.lat, center.lng], {
          radius: radiusKm * 1000,
          color: '#102E2A',
          weight: 1.25,
          fillColor: '#287A55',
          fillOpacity: 0.08,
        }).addTo(group);
      }
    }

    for (const business of mappableBusinesses) {
      const lat = business.lat as number;
      const lng = business.lng as number;
      const isRecommended = Boolean(business.ranking?.isRecommended);

      const marker = L.marker([lat, lng], {
        icon: createPinIcon(isRecommended ? 'recommended' : 'default'),
        title: business.name,
      });

      // Build popup strictly via DOM APIs (textContent) to prevent XSS from untrusted records
      const popupRoot = document.createElement('div');
      popupRoot.style.minWidth = '190px';
      popupRoot.style.fontFamily = 'Plus Jakarta Sans, system-ui, sans-serif';

      const titleEl = document.createElement('div');
      titleEl.textContent = business.name;
      titleEl.style.fontWeight = '700';
      titleEl.style.fontSize = '13px';
      titleEl.style.color = '#202A32';
      popupRoot.appendChild(titleEl);

      const isOsmUnverified =
        !business.is_verified &&
        (business.status ?? '').toLowerCase() === 'unverified' &&
        (business.data_source ?? '').toLowerCase() === 'openstreetmap_overpass';

      const metaParts = [
        formatCategoryLabel(business.category),
        isOsmUnverified
          ? 'OpenStreetMap — Unverified'
          : business.is_verified
            ? 'Verified'
            : 'Unverified',
      ];
      const formattedDist = formatDistanceKm(business.distanceKm);
      if (formattedDist) {
        metaParts.push(formattedDist);
      }

      const metaEl = document.createElement('div');
      metaEl.textContent = metaParts.join(' · ');
      metaEl.style.fontSize = '12px';
      metaEl.style.color = '#697871';
      metaEl.style.marginTop = '4px';
      popupRoot.appendChild(metaEl);

      if (isRecommended) {
        const recEl = document.createElement('div');
        recEl.textContent = 'SmartQ Recommended';
        recEl.style.fontSize = '11px';
        recEl.style.fontWeight = '700';
        recEl.style.color = '#287A55';
        recEl.style.marginTop = '4px';
        popupRoot.appendChild(recEl);
      }

      if (!singlePinMode) {
        const linkBtn = document.createElement('button');
        linkBtn.type = 'button';
        linkBtn.textContent = 'View Profile';
        linkBtn.style.marginTop = '8px';
        linkBtn.style.padding = '6px 12px';
        linkBtn.style.fontSize = '12px';
        linkBtn.style.fontWeight = '600';
        linkBtn.style.color = '#F5F1E8';
        linkBtn.style.backgroundColor = '#102E2A';
        linkBtn.style.border = '1px solid rgba(201,155,82,0.45)';
        linkBtn.style.borderRadius = '8px';
        linkBtn.style.cursor = 'pointer';
        linkBtn.addEventListener('click', () => {
          navigate(getProfilePath(business));
        });
        popupRoot.appendChild(linkBtn);
      }

      marker.bindPopup(popupRoot);
      marker.addTo(group);
      boundsPoints.push([lat, lng]);
    }

    if (singlePinMode && mappableBusinesses.length === 1) {
      map.setView([mappableBusinesses[0].lat as number, mappableBusinesses[0].lng as number], 15);
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 15 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13);
    } else {
      map.setView([activeCenter.lat, activeCenter.lng], 12);
    }

    map.invalidateSize();
  }, [mappableBusinesses, center, radiusKm, singlePinMode, navigate]);

  return (
    <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] overflow-hidden shadow-xs">
      <div
        ref={containerRef}
        className={`w-full ${heightClassName} z-0`}
        aria-label="Bhopal Live Service Map"
      />
      {!singlePinMode ? (
        <div className="px-4 py-2.5 border-t border-[var(--sq-border)] bg-[var(--sq-surface-soft)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text-muted)]">
          <span className="font-mono tabular-nums">
            Showing {mappableBusinesses.length} mapped listing{mappableBusinesses.length === 1 ? '' : 's'}
            {unmappedCount > 0
              ? ` · ${unmappedCount} without coordinates omitted from map`
              : ''}
          </span>
          <span>Map data &copy; OpenStreetMap contributors</span>
        </div>
      ) : null}
    </div>
  );
}
