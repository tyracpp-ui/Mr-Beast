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

export function requestBrowserGeolocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Browser geolocation is not supported on this device.'));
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
          reject(new Error('Location permission was denied. Select a Bhopal locality manually instead.'));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('Current GPS location is unavailable. Select a Bhopal locality manually.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location detection timed out. Please try again or choose a locality.'));
        } else {
          reject(new Error('Unable to detect your location.'));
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
