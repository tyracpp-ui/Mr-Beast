import { useCallback, useEffect, useState } from 'react';
import { hasValidCoordinates } from './location';

export interface SavedLocationPreset {
  id: string;
  label: string;
  lat: number;
  lng: number;
  localityId?: string | null;
}

const SYNC_EVENT = 'smartq:saved-items-changed';
const MAX_SAVED_FAVORITES = 100;
const MAX_SAVED_LOCATIONS = 8;

function getFavKey(userId?: string | null): string {
  return `smartq_favorites_v1_${userId || 'guest'}`;
}

function getLocKey(userId?: string | null): string {
  return `smartq_saved_locations_v1_${userId || 'guest'}`;
}

export function readFavoriteBusinessIds(userId?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getFavKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .slice(0, MAX_SAVED_FAVORITES);
  } catch {
    return [];
  }
}

export function writeFavoriteBusinessIds(ids: string[], userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(ids.filter(Boolean))).slice(0, MAX_SAVED_FAVORITES);
    window.localStorage.setItem(getFavKey(userId), JSON.stringify(unique));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function readSavedLocations(userId?: string | null): SavedLocationPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getLocKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SavedLocationPreset => {
        if (!item || typeof item !== 'object') return false;
        const obj = item as Record<string, unknown>;
        return (
          typeof obj.id === 'string' &&
          typeof obj.label === 'string' &&
          obj.label.trim().length > 0 &&
          hasValidCoordinates(Number(obj.lat), Number(obj.lng))
        );
      })
      .slice(0, MAX_SAVED_LOCATIONS);
  } catch {
    return [];
  }
}

export function writeSavedLocations(
  locations: SavedLocationPreset[],
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getLocKey(userId),
      JSON.stringify(locations.slice(0, MAX_SAVED_LOCATIONS))
    );
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function useSavedItems(userId?: string | null) {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    readFavoriteBusinessIds(userId)
  );
  const [savedLocations, setSavedLocations] = useState<SavedLocationPreset[]>(() =>
    readSavedLocations(userId)
  );

  const syncFromStorage = useCallback(() => {
    setFavoriteIds(readFavoriteBusinessIds(userId));
    setSavedLocations(readSavedLocations(userId));
  }, [userId]);

  useEffect(() => {
    syncFromStorage();
    const handler = () => syncFromStorage();
    window.addEventListener(SYNC_EVENT, handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(SYNC_EVENT, handler);
      window.removeEventListener('storage', handler);
    };
  }, [syncFromStorage]);

  const isFavorite = useCallback(
    (businessId: string) => favoriteIds.includes(businessId),
    [favoriteIds]
  );

  const toggleFavorite = useCallback(
    (businessId: string) => {
      if (!businessId) return;
      const current = readFavoriteBusinessIds(userId);
      const next = current.includes(businessId)
        ? current.filter((id) => id !== businessId)
        : [businessId, ...current];
      writeFavoriteBusinessIds(next, userId);
      setFavoriteIds(next);
    },
    [userId]
  );

  const saveLocationPreset = useCallback(
    (preset: Omit<SavedLocationPreset, 'id'>) => {
      const cleanLabel = preset.label.trim().slice(0, 80);
      if (!cleanLabel || !hasValidCoordinates(preset.lat, preset.lng)) return;
      const current = readSavedLocations(userId);
      const existingIdx = current.findIndex(
        (loc) => loc.label.toLowerCase() === cleanLabel.toLowerCase()
      );
      const entry: SavedLocationPreset = {
        id:
          existingIdx >= 0
            ? current[existingIdx].id
            : `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: cleanLabel,
        lat: preset.lat,
        lng: preset.lng,
        localityId: preset.localityId ?? null,
      };
      const next =
        existingIdx >= 0
          ? current.map((loc, idx) => (idx === existingIdx ? entry : loc))
          : [entry, ...current];
      writeSavedLocations(next, userId);
      setSavedLocations(next.slice(0, MAX_SAVED_LOCATIONS));
    },
    [userId]
  );

  const removeSavedLocation = useCallback(
    (presetId: string) => {
      const current = readSavedLocations(userId);
      const next = current.filter((loc) => loc.id !== presetId);
      writeSavedLocations(next, userId);
      setSavedLocations(next);
    },
    [userId]
  );

  return {
    favoriteIds,
    savedLocations,
    isFavorite,
    toggleFavorite,
    saveLocationPreset,
    removeSavedLocation,
  };
}
