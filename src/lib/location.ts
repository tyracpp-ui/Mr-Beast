export interface Coordinates {
  lat: number;
  lng: number;
}

export interface BhopalLocality {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export const BHOPAL_CENTER: Coordinates = {
  lat: 23.2599,
  lng: 77.4126,
};

/**
 * Reference coordinates for major Bhopal localities used solely for user location selection
 * and distance calculations (not business listings).
 */
export const BHOPAL_LOCALITIES: readonly BhopalLocality[] = [
  { id: 'bhopal_center', name: 'All Bhopal (City Center)', lat: 23.2599, lng: 77.4126 },
  { id: 'mp_nagar', name: 'MP Nagar', lat: 23.2332, lng: 77.4343 },
  { id: 'arera_colony', name: 'Arera Colony', lat: 23.2167, lng: 77.434 },
  { id: 'new_market', name: 'New Market', lat: 23.2348, lng: 77.4017 },
  { id: 'kolar_road', name: 'Kolar Road', lat: 23.1755, lng: 77.4184 },
  { id: 'rani_kamlapati', name: 'Rani Kamlapati / Habibganj', lat: 23.2295, lng: 77.4385 },
  { id: 'tt_nagar', name: 'TT Nagar', lat: 23.2371, lng: 77.3997 },
  { id: 'shahpura', name: 'Shahpura', lat: 23.1973, lng: 77.4256 },
  { id: 'saket_nagar', name: 'Saket Nagar', lat: 23.2089, lng: 77.4561 },
  { id: 'hoshangabad_road', name: 'Hoshangabad Road', lat: 23.1782, lng: 77.4547 },
  { id: 'ayodhya_bypass', name: 'Ayodhya Bypass', lat: 23.2856, lng: 77.4659 },
  { id: 'bairagarh', name: 'Bairagarh', lat: 23.2712, lng: 77.3358 },
] as const;

export type RadiusOptionValue = 1 | 3 | 5 | 10 | null;

export const RADIUS_OPTIONS: ReadonlyArray<{ value: RadiusOptionValue; label: string }> = [
  { value: 1, label: '1 km' },
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' },
  { value: 10, label: '10 km' },
  { value: null, label: 'All' },
];

export function hasValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined
): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes real Haversine great-circle distance in kilometers.
 */
export function calculateHaversineKm(from: Coordinates, to: Coordinates): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function formatDistanceKm(distanceKm: number | null | undefined): string | null {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm)) return null;
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function findLocalityByName(name: string | null | undefined): BhopalLocality | null {
  if (!name) return null;
  const cleaned = name.trim().toLowerCase();
  return (
    BHOPAL_LOCALITIES.find(
      (loc) => loc.name.toLowerCase().includes(cleaned) || cleaned.includes(loc.name.toLowerCase())
    ) ?? null
  );
}

export type BrowserPermissionFeature = 'geolocation' | 'microphone';

export type BrowserPermissionQueryState = 'granted' | 'prompt' | 'denied' | 'unknown';

export type GeolocationErrorCode =
  | 'denied'
  | 'iframe_restricted'
  | 'insecure_context'
  | 'unsupported'
  | 'unavailable'
  | 'timeout'
  | 'unknown';

export class GeolocationRequestError extends Error {
  readonly code: GeolocationErrorCode;

  constructor(code: GeolocationErrorCode, message: string) {
    super(message);
    this.name = 'GeolocationRequestError';
    this.code = code;
  }
}

interface DocumentWithPolicy extends Document {
  permissionsPolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
  featurePolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    // Cross-origin frame access throws SecurityError when embedded in an iframe.
    return true;
  }
}

export function isPermissionPolicyBlocked(feature: BrowserPermissionFeature): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as DocumentWithPolicy;
  try {
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return policy.allowsFeature(feature) === false;
    }
  } catch {
    return false;
  }
  return false;
}

export async function getBrowserPermissionStatus(
  feature: BrowserPermissionFeature
): Promise<PermissionStatus | null> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return null;
  }
  try {
    return await navigator.permissions.query({
      name: feature as PermissionName,
    });
  } catch {
    return null;
  }
}

export async function queryBrowserPermission(
  feature: BrowserPermissionFeature
): Promise<BrowserPermissionQueryState> {
  const status = await getBrowserPermissionStatus(feature);
  if (!status) return 'unknown';
  if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
    return status.state;
  }
  return 'unknown';
}

function isPolicyErrorMessage(message: string | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('permissions policy') ||
    lower.includes('feature policy') ||
    lower.includes('disabled in this document') ||
    lower.includes('origin does not have permission')
  );
}

export function requestBrowserGeolocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new GeolocationRequestError(
          'unsupported',
          'Browser location detection is not supported on this device. Please choose a Bhopal area manually.'
        )
      );
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      reject(
        new GeolocationRequestError(
          'insecure_context',
          'Location access requires a secure HTTPS connection. Please choose a Bhopal area manually.'
        )
      );
      return;
    }

    if (isPermissionPolicyBlocked('geolocation')) {
      reject(
        new GeolocationRequestError(
          'iframe_restricted',
          'Location access is restricted inside this embedded preview frame. Open SmartQ directly in a browser tab and allow Location in browser settings, or choose a Bhopal area manually.'
        )
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          if (isPolicyErrorMessage(err.message)) {
            reject(
              new GeolocationRequestError(
                'iframe_restricted',
                'Location access is restricted inside this embedded preview frame. Open SmartQ directly in a browser tab and allow Location in browser settings, or choose a Bhopal area manually.'
              )
            );
            return;
          }

          const message = isRunningInIframe()
            ? 'Location permission was denied. Enable Location in your browser site settings (or open SmartQ outside the preview frame) and tap Retry, or choose a Bhopal area manually.'
            : 'Location permission was denied. Enable Location for this site in your browser settings and tap Retry, or choose a Bhopal area manually.';

          reject(new GeolocationRequestError('denied', message));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(
            new GeolocationRequestError(
              'unavailable',
              'Current GPS location is temporarily unavailable. Tap Retry or choose a Bhopal area manually.'
            )
          );
        } else if (err.code === err.TIMEOUT) {
          reject(
            new GeolocationRequestError(
              'timeout',
              'Location detection timed out. Please tap Retry or choose a Bhopal area manually.'
            )
          );
        } else {
          reject(
            new GeolocationRequestError(
              'unknown',
              'Unable to detect your location right now. Tap Retry or choose a Bhopal area manually.'
            )
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}
