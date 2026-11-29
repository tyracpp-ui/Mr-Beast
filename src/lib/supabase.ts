import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ActiveSupabaseKeyVar =
  | 'VITE_SUPABASE_PUBLISHABLE_KEY'
  | 'VITE_SUPABASE_ANON_KEY'
  | null;

export interface SupabaseConfigStatus {
  isConfigured: boolean;
  clientInitialized: boolean;
  hasUrl: boolean;
  hasKey: boolean;
  urlValid: boolean;
  keyRejectedReason: string | null;
  activeKeyVar: ActiveSupabaseKeyVar;
  missingVars: Array<'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY)'>;
  statusMessage: string;
}

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const rawPublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

const activeKeyVar: ActiveSupabaseKeyVar = rawAnonKey
  ? 'VITE_SUPABASE_ANON_KEY'
  : rawPublishableKey
    ? 'VITE_SUPABASE_PUBLISHABLE_KEY'
    : null;

const rawSupabaseKey = rawAnonKey || rawPublishableKey;

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isNonPlaceholderKey(value: string): boolean {
  if (!value) return false;
  const lowered = value.toLowerCase();
  return (
    !lowered.includes('your_supabase') &&
    !lowered.includes('my_supabase') &&
    !lowered.includes('your-publishable') &&
    !lowered.includes('your-anon') &&
    lowered !== 'changeme'
  );
}

function detectForbiddenSecretKey(value: string): string | null {
  if (!value) return null;
  if (value.startsWith('sb_secret_')) {
    return 'A secret key was detected in frontend environment variables. Use the public Publishable or Anon key instead.';
  }
  const parts = value.split('.');
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payloadJson = atob(normalized);
      const payload = JSON.parse(payloadJson) as { role?: string };
      if (payload.role === 'service_role') {
        return 'A service_role key was detected in frontend environment variables. Use the public Publishable or Anon key instead.';
      }
    } catch {
      // Non-JWT or opaque key format; allow standard validation.
    }
  }
  return null;
}

const hasUrl = rawSupabaseUrl.length > 0;
const urlValid = isValidHttpUrl(rawSupabaseUrl);
const hasKey = isNonPlaceholderKey(rawSupabaseKey);
const keyRejectedReason = hasKey ? detectForbiddenSecretKey(rawSupabaseKey) : null;

export const isSupabaseConfigured: boolean =
  hasUrl && urlValid && hasKey && keyRejectedReason === null;

let initError: string | null = null;
let createdClient: SupabaseClient | null = null;

if (isSupabaseConfigured) {
  try {
    createdClient = createClient(rawSupabaseUrl, rawSupabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (err) {
    initError =
      err instanceof Error
        ? sanitizeSupabaseError(err.message)
        : 'Failed to initialize Supabase client';
    createdClient = null;
  }
}

/**
 * Centralized Supabase client initialized conditionally.
 * Remains null when required environment variables are missing or invalid
 * so the application preview runs safely without requiring credentials.
 * Only public Publishable / Anon keys are accepted in frontend code.
 */
export const supabase: SupabaseClient | null = createdClient;

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}

export function getSupabaseInitError(): string | null {
  return initError;
}

/**
 * Returns sanitized error text guaranteed not to expose API keys, JWTs, or secret tokens.
 */
export function sanitizeSupabaseError(rawMessage: string): string {
  let cleaned = rawMessage || 'Unknown Supabase connection error';

  if (rawSupabaseKey) {
    cleaned = cleaned.split(rawSupabaseKey).join('[REDACTED_KEY]');
  }
  if (rawSupabaseUrl) {
    cleaned = cleaned.split(rawSupabaseUrl).join('[SUPABASE_PROJECT_URL]');
  }

  cleaned = cleaned
    .replace(/sb_(?:publishable|secret)_[A-Za-z0-9._-]+/g, '[REDACTED_KEY]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/(apikey|api_key|key|token)=([^&\s]+)/gi, '$1=[REDACTED]');

  return cleaned.trim();
}

/**
 * Internal helper used strictly by the centralized service layer for live health verification.
 * Never display returned values in UI or logs.
 */
export function getSupabaseEndpointProbeConfig(): {
  url: string;
  key: string;
} | null {
  if (!isSupabaseConfigured || !supabase) {
    return null;
  }
  return {
    url: rawSupabaseUrl,
    key: rawSupabaseKey,
  };
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const missingVars: Array<
    'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY)'
  > = [];

  if (!hasUrl) {
    missingVars.push('VITE_SUPABASE_URL');
  }
  if (!hasKey) {
    missingVars.push('VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY)');
  }

  let statusMessage = 'Supabase client initialized';
  if (!hasUrl || !hasKey) {
    statusMessage = 'Supabase not connected yet';
  } else if (!urlValid) {
    statusMessage = 'Invalid VITE_SUPABASE_URL format (expected https://...)';
  } else if (keyRejectedReason) {
    statusMessage = keyRejectedReason;
  } else if (initError) {
    statusMessage = initError;
  }

  return {
    isConfigured: isSupabaseConfigured,
    clientInitialized: supabase !== null,
    hasUrl,
    hasKey,
    urlValid,
    keyRejectedReason,
    activeKeyVar,
    missingVars,
    statusMessage,
  };
}
