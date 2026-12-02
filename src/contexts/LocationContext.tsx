import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BHOPAL_LOCALITIES,
  GeolocationRequestError,
  findLocalityByName,
  getBrowserPermissionStatus,
  hasValidCoordinates,
  requestBrowserGeolocation,
  type BhopalLocality,
  type Coordinates,
  type GeolocationErrorCode,
} from '../lib/location';
import { businessService } from '../services';
import { useAuth } from './AuthContext';

export type LocationSource = 'locality' | 'gps' | 'profile';
export type GpsPermissionState = 'idle' | 'granted' | GeolocationErrorCode;

export interface ActiveLocation {
  source: LocationSource;
  label: string;
  localityId: string | null;
  coords: Coordinates | null;
}

export interface SavedProfileLocation {
  label: string;
  coords: Coordinates | null;
}

export interface LocationContextValue {
  location: ActiveLocation;
  localities: BhopalLocality[];
  savedProfileLocation: SavedProfileLocation | null;
  isDetectingGps: boolean;
  gpsError: string | null;
  gpsPermissionState: GpsPermissionState;
  selectLocality: (localityId: string) => void;
  selectCustomLocation: (preset: {
    label: string;
    coords: Coordinates;
    localityId?: string | null;
  }) => void;
  detectGpsLocation: () => Promise<void>;
  useSavedProfileLocation: () => void;
  clearGpsError: () => void;
  refreshLocalities: () => Promise<void>;
}

const DEFAULT_LOCALITY: BhopalLocality = BHOPAL_LOCALITIES[0];

const LocationContext = createContext<LocationContextValue | undefined>(undefined);

interface LocationProviderProps {
  children: ReactNode;
}

export function LocationProvider({ children }: LocationProviderProps) {
  const { isAuthenticated, profile } = useAuth();

  const [dbLocalities, setDbLocalities] = useState<BhopalLocality[]>([]);
  const [location, setLocation] = useState<ActiveLocation>({
    source: 'locality',
    label: DEFAULT_LOCALITY.name,
    localityId: DEFAULT_LOCALITY.id,
    coords: { lat: DEFAULT_LOCALITY.lat, lng: DEFAULT_LOCALITY.lng },
  });
  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsPermissionState, setGpsPermissionState] = useState<GpsPermissionState>('idle');
  const isDetectingGpsRef = useRef(false);

  const refreshLocalities = useCallback(async () => {
    const res = await businessService.listActiveLocalities();
    if (!res.connected || res.error || !res.data || res.data.length === 0) {
      return;
    }

    const mapped: BhopalLocality[] = res.data
      .filter((row) => hasValidCoordinates(row.lat, row.lng))
      .map((row) => ({
        id: row.slug,
        name: row.name,
        lat: row.lat as number,
        lng: row.lng as number,
      }));
    setDbLocalities(mapped);
  }, []);

  useEffect(() => {
    void refreshLocalities();
  }, [refreshLocalities]);

  // Passively observe browser geolocation permission changes without triggering any prompt
  useEffect(() => {
    let active = true;
    let statusRef: PermissionStatus | null = null;

    const handleChange = () => {
      if (!active || !statusRef) return;
      if (statusRef.state === 'granted') {
        setGpsError(null);
        setGpsPermissionState('granted');
      } else if (statusRef.state === 'prompt') {
        setGpsError(null);
        setGpsPermissionState('idle');
      } else if (statusRef.state === 'denied') {
        setGpsPermissionState('denied');
      }
    };

    void getBrowserPermissionStatus('geolocation').then((status) => {
      if (!active || !status) return;
      statusRef = status;
      if (status.state === 'granted') {
        setGpsPermissionState('granted');
      } else if (status.state === 'denied') {
        setGpsPermissionState('denied');
      }
      status.addEventListener?.('change', handleChange);
    });

    return () => {
      active = false;
      statusRef?.removeEventListener?.('change', handleChange);
    };
  }, []);

  // Merge DB-imported Bhopal localities with core reference list, keeping City Center first & deduplicated
  const localities = useMemo<BhopalLocality[]>(() => {
    const merged: BhopalLocality[] = [...BHOPAL_LOCALITIES];
    const seenNames = new Set(merged.map((l) => l.name.trim().toLowerCase()));
    const seenIds = new Set(merged.map((l) => l.id.trim().toLowerCase()));

    for (const loc of dbLocalities) {
      const nameKey = loc.name.trim().toLowerCase();
      const idKey = loc.id.trim().toLowerCase();
      if (!seenNames.has(nameKey) && !seenIds.has(idKey)) {
        seenNames.add(nameKey);
        seenIds.add(idKey);
        merged.push(loc);
      }
    }
    return merged;
  }, [dbLocalities]);

  const savedProfileLocation = useMemo<SavedProfileLocation | null>(() => {
    if (!isAuthenticated || !profile) return null;

    const hasAddressText = Boolean(profile.address || profile.locality);
    const hasCoords = hasValidCoordinates(profile.lat, profile.lng);

    if (!hasAddressText && !hasCoords) {
      return null;
    }

    let coords: Coordinates | null = null;
    if (hasCoords) {
      coords = { lat: profile.lat as number, lng: profile.lng as number };
    } else {
      const matchedLocality = findLocalityByName(profile.locality ?? profile.address);
      if (matchedLocality) {
        coords = { lat: matchedLocality.lat, lng: matchedLocality.lng };
      }
    }

    const label =
      [profile.locality, profile.address]
        .filter((part): part is string => Boolean(part))
        .join(' · ') || 'Saved Profile Location';

    return { label, coords };
  }, [isAuthenticated, profile]);

  const selectLocality = useCallback(
    (localityId: string) => {
      const matched = localities.find((loc) => loc.id === localityId) ?? DEFAULT_LOCALITY;
      setGpsError(null);
      setLocation({
        source: 'locality',
        label: matched.name,
        localityId: matched.id,
        coords: { lat: matched.lat, lng: matched.lng },
      });
    },
    [localities]
  );

  const selectCustomLocation = useCallback(
    (preset: { label: string; coords: Coordinates; localityId?: string | null }) => {
      setGpsError(null);
      if (preset.localityId) {
        const matched = localities.find((loc) => loc.id === preset.localityId);
        if (matched) {
          setLocation({
            source: 'locality',
            label: matched.name,
            localityId: matched.id,
            coords: { lat: matched.lat, lng: matched.lng },
          });
          return;
        }
      }
      setLocation({
        source: 'profile',
        label: preset.label,
        localityId: null,
        coords: preset.coords,
      });
    },
    [localities]
  );

  const detectGpsLocation = useCallback(async () => {
    if (isDetectingGpsRef.current) return;
    isDetectingGpsRef.current = true;
    setIsDetectingGps(true);
    setGpsError(null);
    try {
      const coords = await requestBrowserGeolocation();
      setGpsPermissionState('granted');
      setLocation({
        source: 'gps',
        label: 'Current GPS Location',
        localityId: null,
        coords,
      });
    } catch (err) {
      if (err instanceof GeolocationRequestError) {
        setGpsPermissionState(err.code);
        setGpsError(err.message);
      } else {
        setGpsPermissionState('unknown');
        setGpsError(
          err instanceof Error
            ? err.message
            : 'Unable to detect GPS location. Please choose a Bhopal area manually.'
        );
      }
    } finally {
      isDetectingGpsRef.current = false;
      setIsDetectingGps(false);
    }
  }, []);

  const useSavedProfileLocation = useCallback(() => {
    if (!savedProfileLocation) return;
    setGpsError(null);
    setLocation({
      source: 'profile',
      label: `Saved: ${savedProfileLocation.label}`,
      localityId: null,
      coords: savedProfileLocation.coords,
    });
  }, [savedProfileLocation]);

  const clearGpsError = useCallback(() => {
    setGpsError(null);
  }, []);

  const value = useMemo<LocationContextValue>(
    () => ({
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
      refreshLocalities,
    }),
    [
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
      refreshLocalities,
    ]
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocationContext(): LocationContextValue {
  const context = useContext(LocationContext);
  if (!context) {
    throw new Error('useLocationContext must be used within a LocationProvider');
  }
  return context;
}
