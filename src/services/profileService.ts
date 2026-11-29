import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import type { ServiceResult, UserProfile, UserRole } from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const VALID_ROLES: readonly UserRole[] = ['customer', 'business_owner', 'staff', 'admin'];

function normalizeRole(value: unknown): UserRole | null {
  if (typeof value === 'string' && (VALID_ROLES as readonly string[]).includes(value)) {
    return value as UserRole;
  }
  return null;
}

function toOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export const profileService = {
  /**
   * Fetches the authenticated user's profile row from public.profiles,
   * including optional saved address/locality coordinates when present in the schema.
   */
  async getProfileById(userId: string): Promise<ServiceResult<UserProfile>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: sanitizeSupabaseError(error.message),
        connected: true,
      };
    }

    if (!data) {
      return {
        data: null,
        error: 'Profile record not found in public.profiles.',
        connected: true,
      };
    }

    const row = data as Record<string, unknown>;
    const parsedRole = normalizeRole(row.role);
    if (!parsedRole) {
      return {
        data: null,
        error: 'Profile row contains an unrecognized role value.',
        connected: true,
      };
    }

    return {
      data: {
        id: String(row.id),
        email: typeof row.email === 'string' ? row.email : '',
        full_name: toOptionalString(row.full_name),
        role: parsedRole,
        created_at: typeof row.created_at === 'string' ? row.created_at : '',
        is_demo: Boolean(row.is_demo),
        preferred_language: toOptionalString(row.preferred_language),
        address: toOptionalString(row.address ?? row.saved_address),
        locality: toOptionalString(row.locality ?? row.area),
        city: toOptionalString(row.city),
        lat: toOptionalNumber(row.lat ?? row.latitude),
        lng: toOptionalNumber(row.lng ?? row.longitude),
      },
      error: null,
      connected: true,
    };
  },

  /**
   * Persists the authenticated user's preferred language ('en' | 'hi') in public.profiles.
   */
  async updatePreferredLanguage(
    userId: string,
    language: string
  ): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client
      .from('profiles')
      .update({ preferred_language: language })
      .eq('id', userId);

    if (error) {
      return {
        data: null,
        error: sanitizeSupabaseError(error.message),
        connected: true,
      };
    }

    return {
      data: null,
      error: null,
      connected: true,
    };
  },
};
