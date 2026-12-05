import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as webpushModule from 'web-push';
import { registerGovernanceRoutes } from './src/server/governanceHandlers.ts';
import {
  PUBLIC_DIRECTORY_DATA_SOURCE,
  isLiveQueueEligibleBusiness,
  isOpenStreetMapSourceLike,
  isPublicDirectorySourceLike,
  normalizeServerImportBusinessRow,
  serializePublicDirectoryBusinessServer,
  serializePublicOsmBusinessServer,
  serializeSanitizedPublicBusinessServer,
  type AllowedImportTargetStatus,
  type NormalizedServerBusinessRow,
  type SanitizedPublicDirectoryBusiness,
  type SanitizedPublicOsmBusiness,
  type ServerImportCounterSeed,
  type ServerImportProductSeed,
  type ServerImportServiceSeed,
} from './src/lib/osmSafety.ts';
import {
  BHOPAL_46_AUDIT_BY_SLUG,
  BHOPAL_ENRICHED_BY_SLUG,
} from './src/data/bhopalEnrichedDirectory.ts';

const webpush =
  (webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule;

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Allowlist of standard browser Web Push service hosts to prevent SSRF via untrusted endpoints
const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
];

function isSafePushEndpoint(rawEndpoint: string): boolean {
  try {
    const parsed = new URL(rawEndpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) =>
      suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix
    );
  } catch {
    return false;
  }
}

function sanitizeActionUrl(rawUrl: unknown): string {
  if (typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return rawUrl;
  }
  return '/notifications';
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getPushConfig() {
  const vapidPublicKey = (
    process.env.VAPID_PUBLIC_KEY ||
    process.env.VITE_VAPID_PUBLIC_KEY ||
    ''
  ).trim();
  const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:alerts@smartq.app').trim();
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseServiceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  const webhookSecret = (process.env.PUSH_WEBHOOK_SECRET || '').trim();

  const vapidReady = Boolean(vapidPublicKey && vapidPrivateKey);
  const supabaseAdminReady = Boolean(supabaseUrl && supabaseServiceRoleKey);

  return {
    vapidPublicKey: vapidPublicKey || null,
    vapidPrivateKey: vapidPrivateKey || null,
    vapidSubject,
    supabaseUrl: supabaseUrl || null,
    supabaseServiceRoleKey: supabaseServiceRoleKey || null,
    webhookSecret: webhookSecret || null,
    vapidReady,
    supabaseAdminReady,
    fullyConfigured: vapidReady && supabaseAdminReady,
  };
}

type DemoRole = 'customer' | 'business_owner' | 'admin';
const ALLOWED_DEMO_ROLES: readonly DemoRole[] = ['customer', 'business_owner', 'admin'];

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const demoSignInRateBuckets = new Map<string, RateLimitBucket>();
const adminPasscodeFailBuckets = new Map<string, RateLimitBucket>();

function checkRateLimit(
  map: Map<string, RateLimitBucket>,
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const existing = map.get(key);
  if (!existing || existing.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

function getDemoConfig() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  const customerEmail = (process.env.DEMO_CUSTOMER_EMAIL || '').trim();
  const customerPassword = (process.env.DEMO_CUSTOMER_PASSWORD || '').trim();
  const ownerEmail = (process.env.DEMO_OWNER_EMAIL || '').trim();
  const ownerPassword = (process.env.DEMO_OWNER_PASSWORD || '').trim();
  const adminEmail = (process.env.DEMO_ADMIN_EMAIL || '').trim();
  const adminPassword = (process.env.DEMO_ADMIN_PASSWORD || '').trim();
  const adminPasscode = (process.env.DEMO_ADMIN_PASSCODE || '').trim();

  const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
  const customerReady = Boolean(supabaseConfigured && customerEmail && customerPassword);
  const ownerReady = Boolean(supabaseConfigured && ownerEmail && ownerPassword);
  const adminReady = Boolean(
    supabaseConfigured && adminEmail && adminPassword && adminPasscode.length >= 6
  );

  return {
    supabaseUrl: supabaseUrl || null,
    supabaseAnonKey: supabaseAnonKey || null,
    supabaseConfigured,
    adminPasscode: adminPasscode || null,
    customerReady,
    ownerReady,
    adminReady,
    credentials: {
      customer: { email: customerEmail, password: customerPassword },
      business_owner: { email: ownerEmail, password: ownerPassword },
      admin: { email: adminEmail, password: adminPassword },
    },
  };
}

function isSafePublicSupabaseKeyServer(candidate: string): boolean {
  if (!candidate) return false;
  const lowered = candidate.toLowerCase();
  if (
    lowered.includes('your_supabase') ||
    lowered.includes('my_supabase') ||
    lowered.includes('your-publishable') ||
    lowered.includes('your-anon') ||
    lowered === 'changeme'
  ) {
    return false;
  }
  if (candidate.startsWith('sb_secret_')) return false;
  const jwtRole = inspectJwtRole(candidate);
  if (jwtRole === 'service_role') return false;
  return true;
}

function getPublicRuntimeConfig() {
  const rawUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const rawAnonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const rawPublishableKey = (
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const rawVapidPublicKey = (
    process.env.VAPID_PUBLIC_KEY ||
    process.env.VITE_VAPID_PUBLIC_KEY ||
    ''
  ).trim();

  let urlValid = false;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      urlValid = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      urlValid = false;
    }
  }

  const safeAnonKey = isSafePublicSupabaseKeyServer(rawAnonKey) ? rawAnonKey : '';
  const safePublishableKey = isSafePublicSupabaseKeyServer(rawPublishableKey)
    ? rawPublishableKey
    : '';
  const keyRejected =
    (Boolean(rawAnonKey) && !safeAnonKey) ||
    (Boolean(rawPublishableKey) && !safePublishableKey);

  return {
    supabaseUrl: urlValid ? rawUrl : '',
    supabaseAnonKey: safeAnonKey,
    supabasePublishableKey: safePublishableKey,
    vapidPublicKey: rawVapidPublicKey,
    diagnostics: {
      hasUrl: Boolean(rawUrl),
      urlValid,
      hasAnonKey: Boolean(safeAnonKey),
      hasPublishableKey: Boolean(safePublishableKey),
      keyRejected,
      supabaseConfigured: Boolean(urlValid && (safeAnonKey || safePublishableKey)),
      vapidPublicConfigured: Boolean(rawVapidPublicKey),
    },
  };
}

function getSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getPushConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseServiceRoleKey) {
    return null;
  }
  return createClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function createFreshSupabaseAuthClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function createAuthenticatedSupabaseClient(
  url: string,
  anonKey: string,
  accessToken: string
): SupabaseClient {
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

const DEMO_DEFAULT_NAMES: Record<DemoRole, string> = {
  customer: '[Demo] Aarav Sharma (Customer)',
  business_owner: '[Demo] Priya Verma (Shop Owner)',
  admin: '[Demo] SmartQ Admin Sandbox',
};

async function verifyBearerUser(req: Request): Promise<{ id: string; email?: string } | null> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;

  const adminClient = getSupabaseAdminClient();
  if (!adminClient) return null;

  const { data, error } = await adminClient.auth.getUser(token);
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email };
}

// ============================================================================
// Admin Bulk Importer — Server-Side Service-Role + Admin Authorization Helpers
// ============================================================================

const adminImportRateBuckets = new Map<string, RateLimitBucket>();
const ALLOWED_IMPORT_TARGET_STATUSES: readonly AllowedImportTargetStatus[] = [
  'unverified',
  'pending',
  'verified',
  'bookable',
];

function inspectJwtRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const parsed = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as {
      role?: unknown;
    };
    return typeof parsed.role === 'string' ? parsed.role : null;
  } catch {
    return null;
  }
}

function getAdminImportConfig() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  let serviceRoleError: string | null = null;
  if (!supabaseUrl) {
    serviceRoleError =
      'SUPABASE_URL (or VITE_SUPABASE_URL) is missing on the server. Configure it in server environment variables.';
  } else if (!serviceRoleKey) {
    serviceRoleError =
      'Missing SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) in server environment variables. Add your Supabase service_role / secret key in server Secrets (never prefix with VITE_) and restart the server. Row-Level Security remains enabled.';
  } else if (serviceRoleKey.startsWith('sb_publishable_')) {
    serviceRoleError =
      'SUPABASE_SERVICE_ROLE_KEY is set to a publishable key (sb_publishable_...), which cannot bypass RLS. Replace it with your Supabase service_role or sb_secret_ key.';
  } else if (supabaseAnonKey && serviceRoleKey === supabaseAnonKey) {
    serviceRoleError =
      'SUPABASE_SERVICE_ROLE_KEY matches the public anon key, which cannot bypass RLS. Replace it with your Supabase service_role / secret key.';
  } else {
    const jwtRole = inspectJwtRole(serviceRoleKey);
    if (jwtRole === 'anon') {
      serviceRoleError =
        'SUPABASE_SERVICE_ROLE_KEY is a public anon JWT (role=anon) and cannot bypass RLS. Replace it with your Supabase service_role JWT or sb_secret_ key.';
    }
  }

  const serviceRoleReady = Boolean(supabaseUrl && serviceRoleKey && !serviceRoleError);

  return {
    supabaseUrl: supabaseUrl || null,
    supabaseAnonKey: supabaseAnonKey || null,
    serviceRoleKey: serviceRoleReady ? serviceRoleKey : null,
    supabaseUrlConfigured: Boolean(supabaseUrl),
    serviceRoleConfigured: serviceRoleReady,
    serviceRoleError,
    rlsBypassReady: serviceRoleReady,
  };
}

function createServiceRoleSupabaseClient(): SupabaseClient | null {
  const cfg = getAdminImportConfig();
  if (!cfg.supabaseUrl || !cfg.serviceRoleKey) return null;
  return createClient(cfg.supabaseUrl, cfg.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type AdminAuthCheckResult =
  | { ok: true; userId: string; fullName: string | null }
  | { ok: false; status: number; code: string; error: string };

type AppUserRole = 'customer' | 'business_owner' | 'staff' | 'admin';
const ALL_APP_ROLES: readonly AppUserRole[] = ['customer', 'business_owner', 'staff', 'admin'];

type RoleAuthCheckResult =
  | { ok: true; userId: string; role: AppUserRole; fullName: string | null }
  | { ok: false; status: number; code: string; role: AppUserRole | null; error: string };

async function verifyAuthenticatedRole(
  req: Request,
  allowedRoles?: readonly AppUserRole[]
): Promise<RoleAuthCheckResult> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      role: null,
      error: 'Authentication required. Please sign in first.',
    };
  }

  const cfg = getAdminImportConfig();
  if (!cfg.supabaseUrl) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      role: null,
      error: 'SUPABASE_URL is not configured on the server.',
    };
  }

  const serviceClient = createServiceRoleSupabaseClient();
  const authedClient = cfg.supabaseAnonKey
    ? createAuthenticatedSupabaseClient(cfg.supabaseUrl, cfg.supabaseAnonKey, token)
    : null;
  const authVerificationClient = serviceClient ?? authedClient;

  if (!authVerificationClient) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      role: null,
      error: 'Server Supabase auth verification key is not configured.',
    };
  }

  const { data: userData, error: userError } = await authVerificationClient.auth.getUser(token);
  if (userError || !userData?.user?.id) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_SESSION',
      role: null,
      error: 'Your session is invalid or expired. Please sign in again.',
    };
  }

  const userId = userData.user.id;

  // Prefer reading the caller's own profile under their authenticated RLS session first,
  // falling back to service_role only if needed.
  let profile: { id?: string; role?: unknown; full_name?: unknown } | null = null;
  let profileError: { message?: string; code?: string } | null = null;

  if (authedClient) {
    const authedLookup = await authedClient
      .from('profiles')
      .select('id, role, full_name')
      .eq('id', userId)
      .maybeSingle();
    profile = authedLookup.data;
    profileError = authedLookup.error;
  }

  if ((!profile || profileError) && serviceClient) {
    const svcLookup = await serviceClient
      .from('profiles')
      .select('id, role, full_name')
      .eq('id', userId)
      .maybeSingle();
    if (!svcLookup.error && svcLookup.data) {
      profile = svcLookup.data;
      profileError = null;
    } else if (!authedClient) {
      profileError = svcLookup.error;
    }
  }

  if (profileError) {
    return {
      ok: false,
      status: 500,
      code: 'PROFILE_LOOKUP_FAILED',
      role: null,
      error: 'Unable to verify account role from public.profiles.',
    };
  }

  const rawRole = typeof profile?.role === 'string' ? profile.role.trim().toLowerCase() : '';
  const resolvedRole = (ALL_APP_ROLES as readonly string[]).includes(rawRole)
    ? (rawRole as AppUserRole)
    : null;

  if (!resolvedRole) {
    return {
      ok: false,
      status: 403,
      code: 'ROLE_MISSING',
      role: null,
      error: 'Forbidden: your account does not have an assigned SmartQ role.',
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(resolvedRole)) {
    return {
      ok: false,
      status: 403,
      code: 'ROLE_FORBIDDEN',
      role: resolvedRole,
      error: `Forbidden: this area requires ${allowedRoles.join(' or ')} access.`,
    };
  }

  return {
    ok: true,
    userId,
    role: resolvedRole,
    fullName: typeof profile?.full_name === 'string' ? profile.full_name : null,
  };
}

async function verifyAdminImportRequest(req: Request): Promise<AdminAuthCheckResult> {
  const result = await verifyAuthenticatedRole(req, ['admin']);
  if (!result.ok) {
    return {
      ok: false,
      status: result.status,
      code: result.code === 'ROLE_FORBIDDEN' ? 'ADMIN_ROLE_REQUIRED' : result.code,
      error:
        result.code === 'ROLE_FORBIDDEN'
          ? 'Forbidden: only authorized SmartQ admin accounts can run bulk imports.'
          : result.error,
    };
  }
  return {
    ok: true,
    userId: result.userId,
    fullName: result.fullName,
  };
}

function isMissingColumnErrorServer(message: string | null | undefined, colName: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes(colName.toLowerCase()) &&
    (lower.includes('column') || lower.includes('schema cache') || lower.includes('does not exist'))
  );
}

function isMissingTableErrorServer(message: string | null | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('42p01') ||
    lower.includes('pgrst205')
  );
}

function toTrimmedStringOrNull(value: unknown, maxLength = 300): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function toFiniteCoordOrNull(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function slugifyServer(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

function buildDupKeyServer(name: string, locality: string | null): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, ' ')}::${(locality ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
}

async function fetchAllBusinessSignaturesServer(serviceClient: SupabaseClient): Promise<{
  signatures: Array<{ id?: string; name: string; locality: string | null; slug: string | null }>;
  error: string | null;
}> {
  const pageSize = 1000;
  const signatures: Array<{
    id?: string;
    name: string;
    locality: string | null;
    slug: string | null;
  }> = [];
  let from = 0;

  while (from < 20000) {
    const { data, error } = await serviceClient
      .from('businesses')
      .select('id, name, locality, slug')
      .range(from, from + pageSize - 1);

    if (error) {
      return { signatures, error: error.message.slice(0, 240) };
    }

    const rows = (data ?? []) as Array<{
      id?: string | null;
      name?: string | null;
      locality?: string | null;
      slug?: string | null;
    }>;

    for (const row of rows) {
      if (row.name) {
        signatures.push({
          id: row.id ?? undefined,
          name: row.name,
          locality: row.locality ?? null,
          slug: row.slug ?? null,
        });
      }
    }

    if (rows.length < pageSize) break;
    from += pageSize;
  }

  return { signatures, error: null };
}

async function insertChildRecordsWithServiceRole(
  serviceClient: SupabaseClient,
  params: {
    businessId: string;
    services: ServerImportServiceSeed[];
    counters: ServerImportCounterSeed[];
    products: ServerImportProductSeed[];
  }
): Promise<{ services: number; counters: number; products: number }> {
  let servicesInserted = 0;
  let countersInserted = 0;
  let productsInserted = 0;

  if (params.services.length > 0) {
    const { data: existingSvcs } = await serviceClient
      .from('services')
      .select('name')
      .eq('business_id', params.businessId);
    const existingNames = new Set(
      ((existingSvcs ?? []) as Array<{ name?: string }>).map((s) =>
        (s.name ?? '').trim().toLowerCase()
      )
    );
    const toInsert = params.services.filter(
      (s) => !existingNames.has(s.name.trim().toLowerCase())
    );
    if (toInsert.length > 0) {
      let svcRes = await serviceClient.from('services').insert(
        toInsert.map((s) => ({
          business_id: params.businessId,
          name: s.name,
          description: s.description,
          estimated_duration_min: s.estimated_duration_min,
          price: s.price,
          is_active: true,
        }))
      );
      if (
        svcRes.error &&
        (isMissingColumnErrorServer(svcRes.error.message, 'estimated_duration_min') ||
          isMissingColumnErrorServer(svcRes.error.message, 'price'))
      ) {
        svcRes = await serviceClient.from('services').insert(
          toInsert.map((s) => ({
            business_id: params.businessId,
            name: s.name,
            description: s.description,
            estimated_duration_minutes: s.estimated_duration_min,
            is_active: true,
          }))
        );
      }
      if (!svcRes.error) {
        servicesInserted += toInsert.length;
      }
    }
  }

  if (params.counters.length > 0) {
    const { data: existingCtrs } = await serviceClient
      .from('counters')
      .select('name')
      .eq('business_id', params.businessId);
    const existingNames = new Set(
      ((existingCtrs ?? []) as Array<{ name?: string }>).map((c) =>
        (c.name ?? '').trim().toLowerCase()
      )
    );
    const toInsert = params.counters.filter(
      (c) => !existingNames.has(c.name.trim().toLowerCase())
    );
    if (toInsert.length > 0) {
      const ctrRes = await serviceClient.from('counters').insert(
        toInsert.map((c) => ({
          business_id: params.businessId,
          name: c.name,
          counter_number: c.counter_number,
          status: 'active',
          is_active: true,
        }))
      );
      if (!ctrRes.error) {
        countersInserted += toInsert.length;
      }
    }
  }

  if (params.products.length > 0) {
    const { data: existingProds } = await serviceClient
      .from('products')
      .select('name')
      .eq('business_id', params.businessId);
    const existingNames = new Set(
      ((existingProds ?? []) as Array<{ name?: string }>).map((p) =>
        (p.name ?? '').trim().toLowerCase()
      )
    );
    const toInsert = params.products.filter(
      (p) => !existingNames.has(p.name.trim().toLowerCase())
    );
    if (toInsert.length > 0) {
      const prodRes = await serviceClient.from('products').insert(
        toInsert.map((p) => ({
          business_id: params.businessId,
          name: p.name,
          price: p.price,
          in_stock: p.in_stock,
        }))
      );
      if (!prodRes.error) {
        productsInserted += toInsert.length;
      }
    }
  }

  return {
    services: servicesInserted,
    counters: countersInserted,
    products: productsInserted,
  };
}

interface PushDeliverySummary {
  delivered: boolean;
  sentCount: number;
  deactivatedCount: number;
  failedCount: number;
  skippedReason?: string;
}

async function deliverPushToUser(params: {
  adminClient: SupabaseClient;
  userId: string;
  category: string;
  title: string;
  body: string;
  actionUrl: string;
  notificationId?: string | null;
  eventType?: string | null;
  bypassPreferenceCheck?: boolean;
}): Promise<PushDeliverySummary> {
  const cfg = getPushConfig();
  if (!cfg.vapidReady || !cfg.vapidPublicKey || !cfg.vapidPrivateKey) {
    return {
      delivered: false,
      sentCount: 0,
      deactivatedCount: 0,
      failedCount: 0,
      skippedReason: 'vapid_not_configured',
    };
  }

  if (!params.bypassPreferenceCheck && params.category !== 'security') {
    const { data: prefs } = await params.adminClient
      .from('notification_preferences')
      .select('push_enabled')
      .eq('user_id', params.userId)
      .maybeSingle();

    if (prefs && prefs.push_enabled === false) {
      return {
        delivered: false,
        sentCount: 0,
        deactivatedCount: 0,
        failedCount: 0,
        skippedReason: 'push_disabled_by_user',
      };
    }
  }

  const { data: subscriptions, error: subError } = await params.adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failure_count')
    .eq('user_id', params.userId)
    .eq('is_active', true)
    .limit(10);

  if (subError || !subscriptions || subscriptions.length === 0) {
    return {
      delivered: false,
      sentCount: 0,
      deactivatedCount: 0,
      failedCount: 0,
      skippedReason: 'no_active_subscriptions',
    };
  }

  webpush.setVapidDetails(cfg.vapidSubject, cfg.vapidPublicKey, cfg.vapidPrivateKey);

  const payload = JSON.stringify({
    notification_id: params.notificationId ?? null,
    event_type: params.eventType ?? 'notification',
    title: params.title.slice(0, 140),
    body: params.body.slice(0, 320),
    action_url: sanitizeActionUrl(params.actionUrl),
    tag: `smartq-${params.eventType ?? 'alert'}`,
  });

  let sentCount = 0;
  let deactivatedCount = 0;
  let failedCount = 0;

  for (const sub of subscriptions) {
    if (!isSafePushEndpoint(sub.endpoint)) {
      await params.adminClient
        .from('push_subscriptions')
        .update({
          is_active: false,
          last_error: 'Rejected non-allowlisted push endpoint',
          updated_at: new Date().toISOString(),
        })
        .eq('id', sub.id);
      deactivatedCount += 1;
      continue;
    }

    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payload,
        { TTL: 300 }
      );
      sentCount += 1;
      await params.adminClient
        .from('push_subscriptions')
        .update({
          last_used_at: new Date().toISOString(),
          failure_count: 0,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', sub.id);
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode ?? 0;
      const errMessage = err instanceof Error ? err.message.slice(0, 200) : 'Web Push error';
      if (statusCode === 404 || statusCode === 410) {
        await params.adminClient
          .from('push_subscriptions')
          .update({
            is_active: false,
            failure_count: (sub.failure_count ?? 0) + 1,
            last_error: `Expired/invalid subscription (HTTP ${statusCode})`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', sub.id);
        deactivatedCount += 1;
      } else {
        failedCount += 1;
        await params.adminClient
          .from('push_subscriptions')
          .update({
            failure_count: (sub.failure_count ?? 0) + 1,
            last_error: errMessage,
            updated_at: new Date().toISOString(),
          })
          .eq('id', sub.id);
      }
    }
  }

  if (sentCount > 0 && params.notificationId) {
    await params.adminClient
      .from('notifications')
      .update({ push_dispatched_at: new Date().toISOString() })
      .eq('id', params.notificationId);
  }

  return {
    delivered: sentCount > 0,
    sentCount,
    deactivatedCount,
    failedCount,
  };
}

async function startServer() {
  const app = express();
  const defaultJsonParser = express.json({ limit: '64kb' });
  const adminImportJsonParser = express.json({ limit: '6mb' });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/admin/import/')) {
      adminImportJsonParser(req, res, next);
    } else {
      defaultJsonParser(req, res, next);
    }
  });

  // Public runtime browser configuration (ONLY public URL + anon/publishable key; NEVER secrets).
  // Loaded synchronously in index.html before /src/main.tsx so production builds always receive
  // runtime-injected Supabase environment variables even if not present during `vite build`.
  app.get('/runtime-config.js', (_req: Request, res: Response) => {
    const publicCfg = getPublicRuntimeConfig();
    const safePayload = JSON.stringify({
      supabaseUrl: publicCfg.supabaseUrl,
      supabaseAnonKey: publicCfg.supabaseAnonKey,
      supabasePublishableKey: publicCfg.supabasePublishableKey,
      vapidPublicKey: publicCfg.vapidPublicKey,
    })
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/\//g, '\\u002f')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');

    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.send(`window.__SMARTQ_RUNTIME_CONFIG__ = Object.freeze(${safePayload});\n`);
  });

  // Safe boolean-only public configuration diagnostics endpoint (never returns secret values)
  app.get('/api/config/public', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const publicCfg = getPublicRuntimeConfig();
    res.json({
      ok: true,
      ...publicCfg.diagnostics,
    });
  });

  // Read-only localities endpoint: queries public.localities under public anon RLS and degrades cleanly
  // (HTTP 200 with fallback metadata) if the Phase 16A public.localities table has not been created yet.
  let localitiesTableMissingUntil = 0;
  app.get('/api/localities', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    const cfg = getDemoConfig();
    if (!cfg.supabaseConfigured || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      res.json({
        ok: true,
        source: 'fallback',
        tableReady: false,
        localities: [],
      });
      return;
    }

    if (Date.now() < localitiesTableMissingUntil) {
      res.json({
        ok: true,
        source: 'fallback',
        tableReady: false,
        localities: [],
      });
      return;
    }

    const publicClient = createFreshSupabaseAuthClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data, error } = await publicClient
      .from('localities')
      .select('id, slug, name, ward, city, lat, lng, data_source, is_active, created_at')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .limit(200);

    if (error) {
      if (isMissingTableErrorServer(error.message) || error.code === 'PGRST205' || error.code === '42P01') {
        localitiesTableMissingUntil = Date.now() + 60_000;
        res.json({
          ok: true,
          source: 'fallback',
          tableReady: false,
          localities: [],
        });
        return;
      }
      res.status(502).json({
        ok: false,
        source: 'database',
        tableReady: true,
        localities: [],
        error: 'Unable to load localities from Supabase right now.',
      });
      return;
    }

    localitiesTableMissingUntil = 0;
    res.json({
      ok: true,
      source: 'database',
      tableReady: true,
      localities: data ?? [],
    });
  });

  // ==========================================================================
  // Sanitized Public OpenStreetMap Directory API (Does NOT broaden table RLS)
  // ==========================================================================
  // Exposes ONLY strictly eligible unverified OSM Overpass directory records:
  //   data_source = 'openstreetmap_overpass'
  //   status = 'unverified'
  //   booking_enabled = false
  // Explicitly excludes owner_id, phone/contact numbers, internal metadata,
  // admin fields, and any non-OSM / pending / rejected records.
  const OSM_PUBLIC_SELECT_COLUMNS_BASE =
    'id, slug, name, category, subcategory, address, locality, ward, city, lat, lng, data_source, status, booking_enabled, created_at';
  const publicOsmRateBuckets = new Map<string, RateLimitBucket>();
  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function isSafePublicIdentifier(value: string): boolean {
    if (!value || value.length > 200) return false;
    // Reject control characters or path traversal attempts; Supabase .eq/.ilike parameterizes safely
    return !/[\u0000-\u001f\u007f\\]/.test(value);
  }

  let cachedOsmDirectory: { expiresAt: number; items: SanitizedPublicOsmBusiness[] } | null = null;
  let inflightOsmFetch: Promise<SanitizedPublicOsmBusiness[]> | null = null;

  async function loadSanitizedOsmDirectory(
    serviceClient: SupabaseClient
  ): Promise<SanitizedPublicOsmBusiness[]> {
    const now = Date.now();
    if (cachedOsmDirectory && cachedOsmDirectory.expiresAt > now) {
      return cachedOsmDirectory.items;
    }
    if (inflightOsmFetch) {
      return inflightOsmFetch;
    }

    inflightOsmFetch = (async () => {
      const collected: SanitizedPublicOsmBusiness[] = [];
      const pageSize = 1000;
      let from = 0;
      let useExtendedSelect = true;

      while (from < 10000) {
        const selectCols = useExtendedSelect
          ? `${OSM_PUBLIC_SELECT_COLUMNS_BASE}, description, opening_hours`
          : OSM_PUBLIC_SELECT_COLUMNS_BASE;

        const initial = await serviceClient
          .from('businesses')
          .select(selectCols as string)
          .or('data_source.ilike.%osm%,data_source.ilike.%openstreetmap%,data_source.ilike.%overpass%')
          .eq('status', 'unverified')
          .eq('booking_enabled', false)
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1);

        let rawData: unknown[] | null = (initial.data as unknown[] | null) ?? null;
        let error = initial.error;

        if (error && useExtendedSelect) {
          useExtendedSelect = false;
          const retry = await serviceClient
            .from('businesses')
            .select(OSM_PUBLIC_SELECT_COLUMNS_BASE)
            .or('data_source.ilike.%osm%,data_source.ilike.%openstreetmap%,data_source.ilike.%overpass%')
            .eq('status', 'unverified')
            .eq('booking_enabled', false)
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, from + pageSize - 1);
          rawData = (retry.data as unknown[] | null) ?? null;
          error = retry.error;
        }

        if (error) {
          throw new Error(error.message);
        }

        const rows = (rawData ?? []) as Record<string, unknown>[];
        for (const row of rows) {
          const clean = serializePublicOsmBusinessServer(row);
          if (clean) collected.push(clean);
        }

        if (rows.length < pageSize) break;
        from += pageSize;
      }

      cachedOsmDirectory = {
        expiresAt: Date.now() + 60_000,
        items: collected,
      };
      return collected;
    })();

    try {
      return await inflightOsmFetch;
    } finally {
      inflightOsmFetch = null;
    }
  }

  // Server-side role authorization verification endpoint
  app.get('/api/auth/verify-access', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawRoles = typeof req.query.roles === 'string' ? req.query.roles : '';
    const requestedRoles = rawRoles
      .split(',')
      .map((r) => r.trim().toLowerCase())
      .filter((r): r is AppUserRole => (ALL_APP_ROLES as readonly string[]).includes(r));

    const auth = await verifyAuthenticatedRole(
      req,
      requestedRoles.length > 0 ? requestedRoles : undefined
    );
    if (!auth.ok) {
      res.status(auth.status).json({
        ok: false,
        code: auth.code,
        role: auth.role,
        error: auth.error,
      });
      return;
    }

    res.json({
      ok: true,
      userId: auth.userId,
      role: auth.role,
    });
  });

  app.get('/api/public/osm-businesses', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(publicOsmRateBuckets, clientIp, 120, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many directory requests. Please wait a moment and retry.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=60');
    const serviceClient = createServiceRoleSupabaseClient();
    if (!serviceClient) {
      res.json({
        ok: true,
        totalCount: 0,
        businesses: [],
      });
      return;
    }

    try {
      const items = await loadSanitizedOsmDirectory(serviceClient);
      res.json({
        ok: true,
        totalCount: items.length,
        businesses: items,
      });
    } catch {
      res.status(502).json({
        ok: false,
        code: 'OSM_DIRECTORY_UNAVAILABLE',
        totalCount: 0,
        businesses: [],
        error: 'Unable to load public directory listings right now.',
      });
    }
  });

  // Sanitized Public Bhopal Directory API (bhopal_public_directory_2026)
  // Exposes strictly unverified, non-bookable directory records with evidence-backed metadata
  // without broadening anonymous table RLS.
  let cachedPublicDirectory: {
    expiresAt: number;
    items: Array<SanitizedPublicDirectoryBusiness & Record<string, unknown>>;
  } | null = null;
  let inflightPublicDirectoryFetch: Promise<
    Array<SanitizedPublicDirectoryBusiness & Record<string, unknown>>
  > | null = null;

  function mergeAuditedDirectoryMetadata(
    clean: SanitizedPublicDirectoryBusiness
  ): SanitizedPublicDirectoryBusiness & Record<string, unknown> {
    const slug = (clean.slug ?? '').trim().toLowerCase();
    const audited = slug ? BHOPAL_ENRICHED_BY_SLUG[slug] : undefined;
    const audit = slug ? BHOPAL_46_AUDIT_BY_SLUG[slug] : undefined;
    if (!audited) {
      return { ...clean };
    }
    const logoFromAudited =
      audited.media_assets.find((m) => m.media_type === 'logo')?.url ?? null;
    const coverFromAudited =
      audited.media_assets.find((m) => m.media_type !== 'logo')?.url ?? null;
    const mergedPhotos = Array.from(
      new Set([
        ...clean.photos,
        ...audited.media_assets.map((m) => m.url),
      ])
    ).slice(0, 12);

    return {
      ...clean,
      description: clean.description ?? audited.description,
      neighbourhood: clean.neighbourhood ?? audited.neighbourhood,
      pin_code: clean.pin_code ?? audited.pin_code,
      lat: clean.lat ?? audited.lat,
      lng: clean.lng ?? audited.lng,
      location_accuracy: clean.location_accuracy ?? audited.location_accuracy,
      map_url: clean.map_url ?? audited.map_url,
      phone: clean.phone ?? audited.phone,
      secondary_phone: clean.secondary_phone ?? audited.secondary_phone,
      email: clean.email ?? audited.public_email,
      whatsapp_number: clean.whatsapp_number ?? audited.whatsapp_number,
      website: clean.website ?? audited.website,
      logo_url: clean.logo_url ?? logoFromAudited,
      cover_image_url: clean.cover_image_url ?? coverFromAudited,
      photos: mergedPhotos,
      opening_hours: clean.opening_hours ?? audited.opening_hours_summary,
      opening_hours_verified:
        clean.opening_hours_verified || audited.opening_hours_verified,
      facilities: clean.facilities.length > 0 ? clean.facilities : [...audited.facilities],
      specializations:
        clean.specializations.length > 0 ? clean.specializations : [...audited.specializations],
      accessibility_info: clean.accessibility_info ?? audited.accessibility_info,
      source_url: clean.source_url ?? audited.source_url,
      data_collected_at: clean.data_collected_at ?? audited.data_collected_at,
      quality_status: clean.quality_status ?? audit?.qualityStatus ?? null,
      data_confidence_score: clean.data_confidence_score ?? audit?.confidenceScore ?? null,
      last_verified_at: clean.last_verified_at ?? audited.data_collected_at,
      operating_hours: audited.operating_hours,
      public_services: audited.public_services,
      media_assets: audited.media_assets,
      // Always clamp security invariants regardless of source
      status: 'unverified',
      verification_status: 'unverified',
      is_verified: false,
      booking_enabled: false,
      is_demo: false,
    };
  }

  async function loadSanitizedPublicDirectory(
    serviceClient: SupabaseClient
  ): Promise<Array<SanitizedPublicDirectoryBusiness & Record<string, unknown>>> {
    const now = Date.now();
    if (cachedPublicDirectory && cachedPublicDirectory.expiresAt > now) {
      return cachedPublicDirectory.items;
    }
    if (inflightPublicDirectoryFetch) {
      return inflightPublicDirectoryFetch;
    }

    inflightPublicDirectoryFetch = (async () => {
      const { data, error } = await serviceClient
        .from('businesses')
        .select('*')
        .eq('data_source', PUBLIC_DIRECTORY_DATA_SOURCE)
        .eq('status', 'unverified')
        .eq('booking_enabled', false)
        .is('owner_id', null)
        .order('name', { ascending: true })
        .limit(500);

      if (error) {
        throw new Error(error.message);
      }

      const rows = (data ?? []) as Record<string, unknown>[];
      const collected: Array<SanitizedPublicDirectoryBusiness & Record<string, unknown>> = [];
      for (const row of rows) {
        const clean = serializePublicDirectoryBusinessServer(row);
        if (clean) {
          collected.push(mergeAuditedDirectoryMetadata(clean));
        }
      }

      cachedPublicDirectory = {
        expiresAt: Date.now() + 60_000,
        items: collected,
      };
      return collected;
    })();

    try {
      return await inflightPublicDirectoryFetch;
    } finally {
      inflightPublicDirectoryFetch = null;
    }
  }

  app.get('/api/public/directory-businesses', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(publicOsmRateBuckets, clientIp, 120, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many directory requests. Please wait a moment and retry.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=60');
    const serviceClient = createServiceRoleSupabaseClient();
    if (!serviceClient) {
      res.json({
        ok: true,
        totalCount: 0,
        businesses: [],
      });
      return;
    }

    try {
      const items = await loadSanitizedPublicDirectory(serviceClient);
      res.json({
        ok: true,
        totalCount: items.length,
        businesses: items,
      });
    } catch {
      res.status(502).json({
        ok: false,
        code: 'PUBLIC_DIRECTORY_UNAVAILABLE',
        totalCount: 0,
        businesses: [],
        error: 'Unable to load public directory listings right now.',
      });
    }
  });

  app.get('/api/public/osm-businesses/:identifier', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(publicOsmRateBuckets, clientIp, 120, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please wait a moment and retry.',
      });
      return;
    }

    const rawIdentifier =
      typeof req.params.identifier === 'string' ? req.params.identifier.trim() : '';
    const isUuid = UUID_REGEX.test(rawIdentifier);

    if (!isSafePublicIdentifier(rawIdentifier)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_IDENTIFIER',
        error: 'Invalid business identifier.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=60');
    const serviceClient = createServiceRoleSupabaseClient();
    if (!serviceClient) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', business: null });
      return;
    }

    // Serve immediately from warm cache when present
    if (cachedOsmDirectory && cachedOsmDirectory.expiresAt > Date.now()) {
      const cachedMatch = cachedOsmDirectory.items.find((item) =>
        isUuid
          ? item.id === rawIdentifier
          : item.slug?.toLowerCase() === rawIdentifier.toLowerCase()
      );
      if (cachedMatch) {
        res.json({ ok: true, business: cachedMatch });
        return;
      }
    }

    let query = serviceClient
      .from('businesses')
      .select('*')
      .or('data_source.ilike.%osm%,data_source.ilike.%openstreetmap%,data_source.ilike.%overpass%')
      .eq('status', 'unverified')
      .eq('booking_enabled', false);

    query = isUuid ? query.eq('id', rawIdentifier) : query.ilike('slug', rawIdentifier);

    const { data, error } = await query.limit(1).maybeSingle();

    if (error) {
      res.status(502).json({
        ok: false,
        code: 'OSM_LOOKUP_FAILED',
        business: null,
        error: 'Unable to load map listing right now.',
      });
      return;
    }

    const clean = data ? serializePublicOsmBusinessServer(data as Record<string, unknown>) : null;
    if (!clean) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', business: null });
      return;
    }

    res.json({ ok: true, business: clean });
  });

  // Resilient Sanitized Public Business Profile Endpoint (handles both verified and OSM map listings)
  app.get('/api/public/business/:identifier', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(publicOsmRateBuckets, clientIp, 180, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please wait a moment and retry.',
      });
      return;
    }

    const rawIdentifier =
      typeof req.params.identifier === 'string' ? req.params.identifier.trim() : '';
    if (!isSafePublicIdentifier(rawIdentifier)) {
      res.status(400).json({ ok: false, code: 'INVALID_IDENTIFIER', business: null });
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=30');
    const cfg = getDemoConfig();
    const serviceClient = createServiceRoleSupabaseClient();
    const readClient =
      serviceClient ??
      (cfg.supabaseConfigured && cfg.supabaseUrl && cfg.supabaseAnonKey
        ? createFreshSupabaseAuthClient(cfg.supabaseUrl, cfg.supabaseAnonKey)
        : null);

    if (!readClient) {
      res.status(503).json({ ok: false, code: 'SUPABASE_NOT_CONFIGURED', business: null });
      return;
    }

    const isUuid = UUID_REGEX.test(rawIdentifier);
    let rawRow: Record<string, unknown> | null = null;

    if (isUuid) {
      const { data } = await readClient
        .from('businesses')
        .select('*')
        .eq('id', rawIdentifier)
        .maybeSingle();
      rawRow = (data as Record<string, unknown> | null) ?? null;
    } else {
      const exactRes = await readClient
        .from('businesses')
        .select('*')
        .eq('slug', rawIdentifier)
        .limit(1)
        .maybeSingle();
      rawRow = (exactRes.data as Record<string, unknown> | null) ?? null;

      if (!rawRow) {
        const ciRes = await readClient
          .from('businesses')
          .select('*')
          .ilike('slug', rawIdentifier)
          .limit(1)
          .maybeSingle();
        rawRow = (ciRes.data as Record<string, unknown> | null) ?? null;
      }
    }

    const cleanBusiness = rawRow ? serializeSanitizedPublicBusinessServer(rawRow) : null;
    if (!cleanBusiness) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', business: null });
      return;
    }

    const bizId = String(cleanBusiness.id);
    const isVerified = cleanBusiness.is_verified === true;
    const isDirectoryListing = isPublicDirectorySourceLike(cleanBusiness);
    const isOsmListing = isOpenStreetMapSourceLike(cleanBusiness);

    // Enrich public directory business cleanly with DB child tables (falling back to audited snapshot if not yet migrated)
    let finalBusiness: Record<string, unknown> = cleanBusiness;
    if (isDirectoryListing) {
      finalBusiness = mergeAuditedDirectoryMetadata(
        cleanBusiness as unknown as SanitizedPublicDirectoryBusiness
      );
      const [hoursRes, pubSvcRes, mediaRes] = await Promise.all([
        readClient.from('business_operating_hours').select('*').eq('business_id', bizId).limit(7),
        readClient.from('business_public_services').select('*').eq('business_id', bizId).limit(30),
        readClient.from('business_media_assets').select('*').eq('business_id', bizId).limit(12),
      ]);

      if (!hoursRes.error && Array.isArray(hoursRes.data) && hoursRes.data.length > 0) {
        finalBusiness = {
          ...finalBusiness,
          operating_hours: (hoursRes.data as Record<string, unknown>[]).map((h) => ({
            day: h.day_of_week,
            is_closed: Boolean(h.is_closed),
            is_24_hours: Boolean(h.is_24_hours),
            open_time: h.open_time ?? null,
            close_time: h.close_time ?? null,
            break_start: h.break_start ?? null,
            break_end: h.break_end ?? null,
            notes: h.notes ?? null,
            is_verified: Boolean(h.is_verified),
            source_url: h.source_url ?? null,
          })),
        };
      }
      if (!pubSvcRes.error && Array.isArray(pubSvcRes.data) && pubSvcRes.data.length > 0) {
        finalBusiness = {
          ...finalBusiness,
          public_services: (pubSvcRes.data as Record<string, unknown>[]).map((s) => ({
            name: s.name,
            category_label: s.category_label,
            description: s.description ?? null,
            source_url: s.source_url,
          })),
        };
      }
      if (!mediaRes.error && Array.isArray(mediaRes.data) && mediaRes.data.length > 0) {
        finalBusiness = {
          ...finalBusiness,
          media_assets: (mediaRes.data as Record<string, unknown>[]).map((m) => ({
            media_type: m.media_type,
            url: m.url,
            source_url: m.source_url,
            usage_restrictions: m.usage_restrictions,
            is_verified: Boolean(m.is_verified),
          })),
        };
      }
    }

    // Never return fake operational services, counters, or products for unverified OSM or directory listings
    if (isDirectoryListing || isOsmListing) {
      res.json({
        ok: true,
        business: finalBusiness,
        services: [],
        counters: [],
        reviews: [],
        products: [],
      });
      return;
    }

    // Fetch public child records (services, counters, visible reviews, and verified in-stock products)
    const [servicesRes, countersRes, reviewsRes, productsRes] = await Promise.all([
      readClient
        .from('services')
        .select('*')
        .eq('business_id', bizId)
        .eq('is_active', true)
        .limit(50),
      readClient
        .from('counters')
        .select('*')
        .eq('business_id', bizId)
        .eq('is_active', true)
        .limit(30),
      readClient
        .from('reviews')
        .select('id, business_id, rating, comment, is_verified_visit, is_hidden, created_at')
        .eq('business_id', bizId)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(20),
      isVerified
        ? readClient
            .from('products')
            .select('id, business_id, name, price, in_stock, created_at')
            .eq('business_id', bizId)
            .eq('in_stock', true)
            .order('name', { ascending: true })
            .limit(100)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const safeCounters = countersRes.error
      ? []
      : ((countersRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
          id: c.id,
          business_id: c.business_id,
          name: c.name ?? 'Counter',
          counter_number: c.counter_number ?? c.code ?? null,
          status: c.status ?? null,
          is_active: typeof c.is_active === 'boolean' ? c.is_active : true,
        }));

    let finalReviews = reviewsRes.error ? [] : (reviewsRes.data ?? []);
    if (
      reviewsRes.error &&
      serviceClient &&
      cfg.supabaseConfigured &&
      cfg.supabaseUrl &&
      cfg.supabaseAnonKey
    ) {
      const anonFallback = createFreshSupabaseAuthClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      const retry = await anonFallback
        .from('reviews')
        .select('id, business_id, rating, comment, is_verified_visit, is_hidden, created_at')
        .eq('business_id', bizId)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(20);
      if (!retry.error && retry.data) {
        finalReviews = retry.data;
      }
    }

    res.json({
      ok: true,
      business: finalBusiness,
      services: servicesRes.error ? [] : (servicesRes.data ?? []),
      counters: safeCounters,
      reviews: finalReviews,
      products: productsRes.error ? [] : (productsRes.data ?? []),
    });
  });

  // Privacy-Hardened Public Live Queue API (Returns ONLY anonymized token numbers & counter status — ZERO PII)
  app.get('/api/public/live-queue/:identifier', async (req: Request, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(publicOsmRateBuckets, clientIp, 240, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many live queue requests.',
      });
      return;
    }

    const rawIdentifier =
      typeof req.params.identifier === 'string' ? req.params.identifier.trim() : '';
    if (!isSafePublicIdentifier(rawIdentifier)) {
      res.status(400).json({ ok: false, status: 'not_found' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    const cfg = getDemoConfig();
    const serviceClient = createServiceRoleSupabaseClient();
    const readClient =
      serviceClient ??
      (cfg.supabaseConfigured && cfg.supabaseUrl && cfg.supabaseAnonKey
        ? createFreshSupabaseAuthClient(cfg.supabaseUrl, cfg.supabaseAnonKey)
        : null);

    if (!readClient) {
      res.status(503).json({ ok: false, status: 'unconfigured' });
      return;
    }

    const isUuid = UUID_REGEX.test(rawIdentifier);

    // 1. Preferred path: narrowly scoped SECURITY DEFINER RPC returning strictly anonymized JSONB
    const rpcRes = await readClient.rpc('get_public_live_queue', {
      p_slug: isUuid ? null : rawIdentifier,
      p_business_id: isUuid ? rawIdentifier : null,
    });
    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      const rpcPayload = rpcRes.data as Record<string, unknown>;
      const rpcStatus = typeof rpcPayload.status === 'string' ? rpcPayload.status : 'not_found';
      if (rpcStatus === 'not_found') {
        res.status(404).json({ ok: false, status: 'not_found' });
        return;
      }
      const rpcBiz =
        rpcPayload.business && typeof rpcPayload.business === 'object'
          ? (rpcPayload.business as Record<string, unknown>)
          : null;
      if (rpcBiz) {
        if (isOpenStreetMapSourceLike(rpcBiz)) {
          res.status(404).json({ ok: false, status: 'not_found' });
          return;
        }
        res.json({
          ok: true,
          status: rpcStatus,
          business: {
            id: rpcBiz.id,
            slug: rpcBiz.slug ?? null,
            name: rpcBiz.name ?? 'SmartQ Business',
            category: rpcBiz.category ?? 'other',
            locality: rpcBiz.locality ?? null,
            city: rpcBiz.city ?? 'Bhopal',
            queue_paused: Boolean(rpcBiz.queue_paused ?? false),
            booking_enabled: Boolean(rpcBiz.booking_enabled ?? false),
            public_display_enabled:
              typeof rpcBiz.public_display_enabled === 'boolean'
                ? rpcBiz.public_display_enabled
                : true,
          },
          counters: Array.isArray(rpcPayload.counters) ? rpcPayload.counters : [],
          services: Array.isArray(rpcPayload.services) ? rpcPayload.services : [],
          tokens: Array.isArray(rpcPayload.tokens) ? rpcPayload.tokens : [],
          tokensRestricted: false,
        });
        return;
      }
    }

    // 2. Secured server-side fallback with explicit verified-business, status, and non-PII column filtering
    let bizQuery = readClient.from('businesses').select('*');
    bizQuery = isUuid ? bizQuery.eq('id', rawIdentifier) : bizQuery.ilike('slug', rawIdentifier);

    const { data: rawBiz, error: bizError } = await bizQuery.limit(1).maybeSingle();
    if (bizError) {
      res.status(502).json({ ok: false, status: 'error', error: 'Unable to load live queue.' });
      return;
    }

    if (!rawBiz || !isLiveQueueEligibleBusiness(rawBiz as Record<string, unknown>)) {
      res.status(404).json({ ok: false, status: 'not_found' });
      return;
    }

    const cleanBiz = serializeSanitizedPublicBusinessServer(rawBiz as Record<string, unknown>);
    if (!cleanBiz || cleanBiz.is_verified !== true) {
      res.status(404).json({ ok: false, status: 'not_found' });
      return;
    }

    // Minimal zero-PII business payload for public Live Queue TV display
    // (explicitly omits owner_id, phone, email, address, and internal metadata)
    const displayBiz = {
      id: cleanBiz.id,
      slug: cleanBiz.slug ?? null,
      name: cleanBiz.name,
      category: cleanBiz.category ?? 'other',
      locality: cleanBiz.locality ?? null,
      city: cleanBiz.city ?? 'Bhopal',
      queue_paused: Boolean(cleanBiz.queue_paused ?? false),
      booking_enabled: Boolean(cleanBiz.booking_enabled ?? false),
      public_display_enabled:
        typeof cleanBiz.public_display_enabled === 'boolean'
          ? cleanBiz.public_display_enabled
          : true,
      priority_enabled:
        typeof cleanBiz.priority_enabled === 'boolean' ? cleanBiz.priority_enabled : true,
      priority_ratio:
        typeof cleanBiz.priority_ratio === 'number' ? cleanBiz.priority_ratio : 2,
      consecutive_priority_served:
        typeof cleanBiz.consecutive_priority_served === 'number'
          ? cleanBiz.consecutive_priority_served
          : 0,
    };

    if (displayBiz.public_display_enabled === false) {
      res.json({
        ok: true,
        status: 'disabled',
        business: displayBiz,
        counters: [],
        services: [],
        tokens: [],
        tokensRestricted: false,
      });
      return;
    }

    const bizId = String(displayBiz.id);
    // Compute today's date in Asia/Kolkata (IST, UTC+5:30) matching Supabase RPC convention
    const nowUtc = new Date();
    const istDate = new Date(nowUtc.getTime() + 5.5 * 60 * 60 * 1000);
    const todayIst = istDate.toISOString().slice(0, 10);
    // Start of yesterday UTC generously covers IST midnight without dropping any active today token
    const sinceIso = new Date(nowUtc.getTime() - 30 * 60 * 60 * 1000).toISOString();

    const [countersRes, servicesRes, tokensRes] = await Promise.all([
      readClient
        .from('counters')
        .select('id, business_id, name, is_active, created_at')
        .eq('business_id', bizId)
        .order('created_at', { ascending: true })
        .limit(30),
      readClient
        .from('services')
        .select('id, estimated_duration_min')
        .eq('business_id', bizId)
        .eq('is_active', true)
        .limit(50),
      readClient
        .from('queue_tokens')
        .select(
          'id, business_id, service_id, counter_id, token_number, status, is_priority, queue_date, called_at, serving_at, completed_at, no_show_deadline, created_at'
        )
        .eq('business_id', bizId)
        .in('status', ['waiting', 'called', 'recalled', 'serving', 'completed'])
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(300),
    ]);

    const safeCounters = countersRes.error
      ? []
      : ((countersRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
          id: c.id,
          business_id: c.business_id,
          name: c.name ?? 'Counter',
          is_active: typeof c.is_active === 'boolean' ? c.is_active : true,
        }));

    let finalTokensRes = tokensRes;
    if (finalTokensRes.error && cfg.supabaseConfigured && cfg.supabaseUrl && cfg.supabaseAnonKey) {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (bearerToken) {
        const userClient = createAuthenticatedSupabaseClient(
          cfg.supabaseUrl,
          cfg.supabaseAnonKey,
          bearerToken
        );
        const retry = await userClient
          .from('queue_tokens')
          .select(
            'id, business_id, service_id, counter_id, token_number, status, is_priority, queue_date, called_at, serving_at, completed_at, no_show_deadline, created_at'
          )
          .eq('business_id', bizId)
          .in('status', ['waiting', 'called', 'recalled', 'serving', 'completed'])
          .gte('created_at', sinceIso)
          .order('created_at', { ascending: false })
          .limit(300);
        if (!retry.error) {
          finalTokensRes = retry;
        }
      }
    }

    const rawTokens = finalTokensRes.error
      ? []
      : ((finalTokensRes.data ?? []) as Record<string, unknown>[])
          .filter((t) => {
            const qDate = typeof t.queue_date === 'string' ? t.queue_date.slice(0, 10) : null;
            if (qDate) return qDate === todayIst;
            const created = typeof t.created_at === 'string' ? Date.parse(t.created_at) : NaN;
            if (!Number.isFinite(created)) return false;
            const createdIst = new Date(created + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
            return createdIst === todayIst;
          })
          .map((t) => ({
            id: t.id,
            business_id: t.business_id,
            service_id: t.service_id ?? null,
            counter_id: t.counter_id ?? null,
            token_number: t.token_number,
            display_token:
              typeof t.token_number === 'number' && t.token_number > 0
                ? `#${t.token_number}`
                : '#—',
            status: t.status,
            priority: t.is_priority === true ? 1 : 0,
            queue_date: t.queue_date ?? null,
            called_at: t.called_at ?? null,
            serving_started_at: t.serving_at ?? null,
            completed_at: t.completed_at ?? null,
            no_show_deadline: t.no_show_deadline ?? null,
            created_at: t.created_at,
          }));

    res.json({
      ok: true,
      status: 'ok',
      business: displayBiz,
      counters: safeCounters,
      services: servicesRes.error ? [] : (servicesRes.data ?? []),
      tokens: rawTokens,
      tokensRestricted: Boolean(finalTokensRes.error),
    });
  });

  // Phase 16A: Non-secret demo readiness probe (NEVER exposes emails, passwords, or passcodes)
  app.get('/api/demo/status', (_req: Request, res: Response) => {
    const cfg = getDemoConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      supabaseConfigured: cfg.supabaseConfigured,
      customerReady: cfg.customerReady,
      ownerReady: cfg.ownerReady,
      adminReady: cfg.adminReady,
      adminPasscodeRequired: true,
    });
  });

  // Phase 16A: Server-side standard Supabase Auth demo sign-in (never exposes credentials or requires service role key)
  app.post('/api/demo/signin', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(demoSignInRateBuckets, clientIp, 15, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many demo login attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const requestedRole = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    if (!(ALLOWED_DEMO_ROLES as readonly string[]).includes(requestedRole)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_DEMO_ROLE',
        error: 'Unsupported demo role requested. Choose customer, business_owner, or admin.',
      });
      return;
    }

    const demoRole = requestedRole as DemoRole;
    const cfg = getDemoConfig();

    if (!cfg.supabaseConfigured || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      res.status(503).json({
        ok: false,
        code: 'SUPABASE_NOT_CONFIGURED',
        error:
          'Supabase connection environment variables are not configured on the server yet. Configure SUPABASE_URL and SUPABASE_ANON_KEY (or VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).',
      });
      return;
    }

    // Strict server-side restriction for Admin Demo — NEVER a public admin backdoor
    if (demoRole === 'admin') {
      if (!cfg.adminPasscode || cfg.adminPasscode.length < 6) {
        res.status(503).json({
          ok: false,
          code: 'DEMO_ADMIN_DISABLED',
          error:
            'Restricted Admin Demo is disabled until DEMO_ADMIN_PASSCODE (min 6 chars) and DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD are configured server-side.',
        });
        return;
      }

      const providedPasscode =
        typeof req.body?.adminPasscode === 'string' ? req.body.adminPasscode.trim() : '';

      if (!providedPasscode || !timingSafeEquals(providedPasscode, cfg.adminPasscode)) {
        const withinFailLimit = checkRateLimit(
          adminPasscodeFailBuckets,
          clientIp,
          5,
          15 * 60 * 1000
        );
        res.status(withinFailLimit ? 403 : 429).json({
          ok: false,
          code: withinFailLimit ? 'INVALID_ADMIN_PASSCODE' : 'ADMIN_PASSCODE_LOCKED',
          error: withinFailLimit
            ? 'Invalid admin demo passcode. Admin demo access is restricted.'
            : 'Too many failed admin passcode attempts. Please wait 15 minutes before retrying.',
        });
        return;
      }
    }

    const creds = cfg.credentials[demoRole];
    if (!creds.email || !creds.password) {
      res.status(503).json({
        ok: false,
        code: 'DEMO_ACCOUNT_NOT_CONFIGURED',
        error: `Demo ${demoRole.replace('_', ' ')} account is not configured yet. Configure the server-side demo credentials to enable this role.`,
      });
      return;
    }

    const authClient = createFreshSupabaseAuthClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email: creds.email,
      password: creds.password,
    });

    let activeSession = signInData.session ?? null;
    let activeUser = signInData.user ?? null;

    // If a non-admin demo account does not exist yet, attempt signUp with its matching non-admin role.
    // Never auto-sign-up admin accounts via public signUp (DB triggers assign customer role to public signups).
    if ((signInError || !activeSession || !activeUser) && demoRole !== 'admin') {
      const signInMsg = (signInError?.message || '').toLowerCase();
      const isUnconfirmedEmail = signInMsg.includes('email not confirmed');

      if (!isUnconfirmedEmail) {
        const { data: signUpData, error: signUpError } = await authClient.auth.signUp({
          email: creds.email,
          password: creds.password,
          options: {
            data: {
              full_name: DEMO_DEFAULT_NAMES[demoRole],
              role: demoRole,
              is_demo: true,
            },
          },
        });

        if (!signUpError && signUpData.session && signUpData.user) {
          activeSession = signUpData.session;
          activeUser = signUpData.user;
        } else if (!signUpError && signUpData.user && !signUpData.session) {
          res.status(409).json({
            ok: false,
            code: 'DEMO_EMAIL_CONFIRMATION_REQUIRED',
            error:
              'Demo account was created in Supabase Auth, but email confirmation is required before it can sign in. Confirm the user in Supabase Dashboard -> Authentication -> Users.',
          });
          return;
        }
      }
    }

    if (!activeSession || !activeUser) {
      res.status(401).json({
        ok: false,
        code: 'DEMO_AUTH_FAILED',
        error:
          'Unable to authenticate the configured demo account in Supabase Auth. Verify that the account exists, email is confirmed, and server-side credentials match.',
      });
      return;
    }

    // Read the signed-in user's own public.profiles row using the authenticated Supabase client (RLS enforced)
    const authedClient = createAuthenticatedSupabaseClient(
      cfg.supabaseUrl,
      cfg.supabaseAnonKey,
      activeSession.access_token
    );

    const { data: existingProfile, error: profileLookupError } = await authedClient
      .from('profiles')
      .select('id, role, full_name')
      .eq('id', activeUser.id)
      .maybeSingle();

    if (profileLookupError) {
      res.status(500).json({
        ok: false,
        code: 'DEMO_PROFILE_LOOKUP_FAILED',
        error: 'Unable to verify the demo account role in public.profiles.',
      });
      return;
    }

    let profileRow = existingProfile as {
      id: string;
      role?: string | null;
      full_name?: string | null;
    } | null;

    // If a freshly signed-up non-admin demo user has no profile row yet, best-effort initialize it under their own RLS session
    if (!profileRow && (demoRole === 'customer' || demoRole === 'business_owner')) {
      const { data: createdProfile } = await authedClient
        .from('profiles')
        .upsert(
          {
            id: activeUser.id,
            full_name: DEMO_DEFAULT_NAMES[demoRole],
            role: demoRole,
          },
          { onConflict: 'id' }
        )
        .select('id, role, full_name')
        .maybeSingle();

      profileRow = createdProfile as {
        id: string;
        role?: string | null;
        full_name?: string | null;
      } | null;
    }

    const resolvedProfileRole =
      typeof profileRow?.role === 'string' ? profileRow.role.trim().toLowerCase() : '';

    // Admin demo always requires a verified database-backed 'admin' role in public.profiles (never auto-promoted)
    if (demoRole === 'admin' && resolvedProfileRole !== 'admin') {
      res.status(403).json({
        ok: false,
        code: 'DEMO_ROLE_MISMATCH',
        error: resolvedProfileRole
          ? `Configured DEMO_ADMIN_EMAIL account has role "${resolvedProfileRole}" in public.profiles instead of "admin". Update that specific account's public.profiles.role to "admin" in Supabase SQL Editor or point DEMO_ADMIN_EMAIL to your admin account.`
          : 'Configured DEMO_ADMIN_EMAIL account has no matching row in public.profiles with role "admin".',
      });
      return;
    }

    // Prevent role escalation if an existing profile row has a different role than requested
    if (resolvedProfileRole && resolvedProfileRole !== demoRole) {
      res.status(403).json({
        ok: false,
        code: 'DEMO_ROLE_MISMATCH',
        error: `Configured demo account has role "${resolvedProfileRole}" in public.profiles instead of "${demoRole}".`,
      });
      return;
    }

    res.json({
      ok: true,
      access_token: activeSession.access_token,
      refresh_token: activeSession.refresh_token,
      role: (resolvedProfileRole as DemoRole) || demoRole,
      email: activeUser.email ?? creds.email,
      full_name: profileRow?.full_name ?? DEMO_DEFAULT_NAMES[demoRole],
      isDemo: true,
    });
  });

  // Public push capability check — NEVER exposes private VAPID or service role keys
  app.get('/api/push/config', (_req: Request, res: Response) => {
    const cfg = getPushConfig();
    res.json({
      configured: cfg.fullyConfigured,
      vapidReady: cfg.vapidReady,
      supabaseAdminReady: cfg.supabaseAdminReady,
      vapidPublicKey: cfg.vapidPublicKey,
    });
  });

  // Authenticated self-test push delivery for the signed-in user's own active subscriptions
  app.post('/api/push/test', async (req: Request, res: Response) => {
    const cfg = getPushConfig();
    if (!cfg.fullyConfigured) {
      res.status(503).json({
        delivered: false,
        configured: false,
        error:
          'Server-side Web Push credentials (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured yet.',
      });
      return;
    }

    const user = await verifyBearerUser(req);
    if (!user) {
      res.status(401).json({ delivered: false, error: 'Authentication required.' });
      return;
    }

    const adminClient = getSupabaseAdminClient();
    if (!adminClient) {
      res.status(503).json({ delivered: false, error: 'Supabase admin client unavailable.' });
      return;
    }

    const summary = await deliverPushToUser({
      adminClient,
      userId: user.id,
      category: 'queue',
      eventType: 'push_test',
      title: 'SmartQ Push Notifications Active',
      body: 'Browser push delivery is working on this device. You will receive real queue and order alerts.',
      actionUrl: '/notifications',
      bypassPreferenceCheck: true,
    });

    res.json(summary);
  });

  // Authenticated dispatch for a newly generated notification owned by the caller
  app.post('/api/push/dispatch-notification', async (req: Request, res: Response) => {
    const cfg = getPushConfig();
    if (!cfg.fullyConfigured) {
      res.status(200).json({ delivered: false, configured: false, skippedReason: 'unconfigured' });
      return;
    }

    const user = await verifyBearerUser(req);
    if (!user) {
      res.status(401).json({ delivered: false, error: 'Authentication required.' });
      return;
    }

    const notificationId =
      typeof req.body?.notificationId === 'string' ? req.body.notificationId.trim() : '';
    if (!notificationId) {
      res.status(400).json({ delivered: false, error: 'notificationId is required.' });
      return;
    }

    const adminClient = getSupabaseAdminClient();
    if (!adminClient) {
      res.status(503).json({ delivered: false, error: 'Supabase admin client unavailable.' });
      return;
    }

    const { data: notification, error } = await adminClient
      .from('notifications')
      .select('id, user_id, category, event_type, title, body, action_url, push_dispatched_at')
      .eq('id', notificationId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !notification) {
      res.status(404).json({ delivered: false, error: 'Notification not found.' });
      return;
    }

    if (notification.push_dispatched_at) {
      res.json({ delivered: false, skippedReason: 'already_dispatched' });
      return;
    }

    const summary = await deliverPushToUser({
      adminClient,
      userId: notification.user_id,
      category: notification.category,
      eventType: notification.event_type,
      title: notification.title,
      body: notification.body,
      actionUrl: sanitizeActionUrl(notification.action_url),
      notificationId: notification.id,
    });

    res.json(summary);
  });

  // Webhook endpoint for Supabase Database Webhook on public.notifications INSERT
  app.post('/api/push/webhook', async (req: Request, res: Response) => {
    const cfg = getPushConfig();
    if (!cfg.fullyConfigured || !cfg.webhookSecret) {
      res.status(503).json({ delivered: false, configured: false });
      return;
    }

    const providedSecret = String(req.headers['x-smartq-webhook-secret'] || '');
    if (!timingSafeEquals(providedSecret, cfg.webhookSecret)) {
      res.status(401).json({ delivered: false, error: 'Unauthorized webhook request.' });
      return;
    }

    const record = req.body?.record as
      | {
          id?: string;
          user_id?: string;
          category?: string;
          event_type?: string;
          title?: string;
          body?: string;
          action_url?: string | null;
        }
      | undefined;

    if (!record?.id || !record?.user_id || !record?.title || !record?.body) {
      res.status(400).json({ delivered: false, error: 'Invalid webhook payload.' });
      return;
    }

    const adminClient = getSupabaseAdminClient();
    if (!adminClient) {
      res.status(503).json({ delivered: false, error: 'Supabase admin client unavailable.' });
      return;
    }

    const summary = await deliverPushToUser({
      adminClient,
      userId: record.user_id,
      category: record.category || 'queue',
      eventType: record.event_type || 'notification',
      title: record.title,
      body: record.body,
      actionUrl: sanitizeActionUrl(record.action_url),
      notificationId: record.id,
    });

    res.json(summary);
  });

  // ==========================================================================
  // Admin Bulk Importer API (Server-Side Service-Role + Admin Role Enforced)
  // ==========================================================================

  app.get('/api/admin/import/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await verifyAdminImportRequest(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const cfg = getAdminImportConfig();
    let rlsBypassReady = cfg.rlsBypassReady;
    let serviceRoleError = cfg.serviceRoleError;

    // Live check that PostgreSQL service_role retains table privileges on public.businesses
    if (rlsBypassReady) {
      const serviceClient = createServiceRoleSupabaseClient();
      if (serviceClient) {
        const probe = await serviceClient.from('businesses').select('id').limit(1);
        if (probe.error) {
          rlsBypassReady = false;
          serviceRoleError =
            probe.error.code === '42501'
              ? 'PostgreSQL role "service_role" lacks table privileges on public.businesses (SQLSTATE 42501). Run GRANT SELECT, INSERT, UPDATE, DELETE ON public.businesses, public.services, public.counters, public.products, public.admin_logs, public.profiles TO service_role; in Supabase SQL Editor.'
              : `Service-role database probe failed: ${probe.error.message.slice(0, 220)}`;
        }
      }
    }

    res.json({
      ok: true,
      adminVerified: true,
      supabaseUrlConfigured: cfg.supabaseUrlConfigured,
      serviceRoleConfigured: cfg.serviceRoleConfigured,
      serviceRoleError,
      rlsBypassReady,
      osmPolicy:
        'OpenStreetMap records are automatically forced to unverified with booking disabled.',
    });
  });

  app.get('/api/admin/import/signatures', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await verifyAdminImportRequest(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const cfg = getAdminImportConfig();
    const serviceClient = createServiceRoleSupabaseClient();
    if (!cfg.rlsBypassReady || !serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error:
          cfg.serviceRoleError ??
          'SUPABASE_SERVICE_ROLE_KEY is missing on the server. Add it to server environment variables and restart.',
      });
      return;
    }

    const { signatures, error } = await fetchAllBusinessSignaturesServer(serviceClient);
    if (error) {
      res.status(500).json({
        ok: false,
        code: 'SIGNATURES_FETCH_FAILED',
        error: `Could not load existing businesses for duplicate check: ${error}`,
      });
      return;
    }

    res.json({
      ok: true,
      signatures,
      totalExisting: signatures.length,
    });
  });

  app.get('/api/admin/import/locality-signatures', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await verifyAdminImportRequest(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const cfg = getAdminImportConfig();
    const serviceClient = createServiceRoleSupabaseClient();
    if (!cfg.rlsBypassReady || !serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error:
          cfg.serviceRoleError ??
          'SUPABASE_SERVICE_ROLE_KEY is missing on the server. Add it to server environment variables and restart.',
      });
      return;
    }

    const { data, error } = await serviceClient
      .from('localities')
      .select('id, slug, name, city')
      .limit(2000);

    if (error) {
      if (isMissingTableErrorServer(error.message)) {
        res.status(404).json({
          ok: false,
          code: 'MISSING_LOCALITIES_TABLE',
          missingTable: true,
          error:
            'The public.localities table has not been created yet. Apply the Phase 16A SQL migration in Supabase SQL Editor first.',
        });
        return;
      }
      res.status(500).json({
        ok: false,
        code: 'LOCALITIES_FETCH_FAILED',
        error: error.message.slice(0, 240),
      });
      return;
    }

    const signatures = (
      (data ?? []) as Array<{ id?: string; slug?: string; name?: string; city?: string }>
    )
      .filter((r) => Boolean(r.slug && r.name))
      .map((r) => ({
        id: r.id,
        slug: r.slug as string,
        name: r.name as string,
        city: r.city || 'Bhopal',
      }));

    res.json({ ok: true, signatures });
  });

  app.post('/api/admin/import/businesses', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await verifyAdminImportRequest(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    if (!checkRateLimit(adminImportRateBuckets, auth.userId, 240, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many bulk import requests. Please wait a minute and retry.',
      });
      return;
    }

    const cfg = getAdminImportConfig();
    const serviceClient = createServiceRoleSupabaseClient();
    if (!cfg.rlsBypassReady || !serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error:
          cfg.serviceRoleError ??
          'SUPABASE_SERVICE_ROLE_KEY is missing on the server. Add it to server Secrets (never VITE_) and restart.',
      });
      return;
    }

    const dryRun = Boolean(req.body?.dryRun);
    const rawRows: unknown[] | null = Array.isArray(req.body?.rows)
      ? (req.body.rows as unknown[])
      : null;
    if (!rawRows || rawRows.length === 0) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_PAYLOAD',
        error: 'Request must include a non-empty rows array.',
      });
      return;
    }

    const maxRows = dryRun ? 2500 : 100;
    if (rawRows.length > maxRows) {
      res.status(400).json({
        ok: false,
        code: 'BATCH_TOO_LARGE',
        error: `Too many rows in a single request (${rawRows.length}). Maximum allowed is ${maxRows} per ${dryRun ? 'dry-run' : 'import batch'}.`,
      });
      return;
    }

    const rawTargetStatus =
      typeof req.body?.targetStatus === 'string' ? req.body.targetStatus.trim().toLowerCase() : '';
    const targetStatus: AllowedImportTargetStatus = (
      ALLOWED_IMPORT_TARGET_STATUSES as readonly string[]
    ).includes(rawTargetStatus)
      ? (rawTargetStatus as AllowedImportTargetStatus)
      : 'unverified';

    const normalizedRows = rawRows.map((item: unknown, idx: number) =>
      normalizeServerImportBusinessRow(
        item && typeof item === 'object' ? (item as Record<string, unknown>) : {},
        targetStatus,
        idx
      )
    );

    if (dryRun) {
      const { signatures, error: sigError } = await fetchAllBusinessSignaturesServer(serviceClient);
      if (sigError) {
        res.status(500).json({
          ok: false,
          code: 'DRY_RUN_DB_PROBE_FAILED',
          error: `Service-role database probe failed: ${sigError}`,
        });
        return;
      }

      const existingDupKeys = new Set<string>();
      const existingSlugs = new Set<string>();
      for (const sig of signatures) {
        existingDupKeys.add(buildDupKeyServer(sig.name, sig.locality));
        if (sig.slug) existingSlugs.add(sig.slug.toLowerCase());
      }

      const seenBatchKeys = new Set<string>();
      let wouldInsertCount = 0;
      let duplicateCount = 0;
      let invalidCount = 0;
      let osmForcedUnverifiedCount = 0;

      const samplePreview: Array<{
        rowNumber: number;
        name: string;
        slug: string;
        data_source: string;
        isOsm: boolean;
        effectiveStatus: AllowedImportTargetStatus;
        booking_enabled: boolean;
        verification_status: string | null;
        action: 'insert' | 'duplicate' | 'invalid';
        reason: string | null;
      }> = [];

      for (const row of normalizedRows) {
        let action: 'insert' | 'duplicate' | 'invalid' = 'insert';
        let reason: string | null = row.invalidReason;

        if (row.invalidReason) {
          action = 'invalid';
          invalidCount += 1;
        } else {
          const dupKey = buildDupKeyServer(row.name, row.locality);
          if (existingDupKeys.has(dupKey) || existingSlugs.has(row.slug.toLowerCase())) {
            action = 'duplicate';
            duplicateCount += 1;
            reason = 'Matches existing business in Supabase (would skip)';
          } else if (seenBatchKeys.has(dupKey)) {
            action = 'duplicate';
            duplicateCount += 1;
            reason = 'Duplicate row within uploaded payload (would skip)';
          } else {
            seenBatchKeys.add(dupKey);
            wouldInsertCount += 1;
            if (row.isOsm) {
              osmForcedUnverifiedCount += 1;
              reason = 'OSM record — server enforces unverified status and booking_enabled=false';
            }
          }
        }

        if (samplePreview.length < 6) {
          samplePreview.push({
            rowNumber: row.rowNumber,
            name: row.name || '(missing name)',
            slug: row.slug,
            data_source: row.data_source,
            isOsm: row.isOsm,
            effectiveStatus: row.effectiveStatus,
            booking_enabled: row.booking_enabled,
            verification_status: row.verification_status,
            action,
            reason,
          });
        }
      }

      res.json({
        ok: true,
        dryRun: true,
        adminVerified: true,
        serviceRoleVerified: true,
        databaseExistingCount: signatures.length,
        checkedCount: normalizedRows.length,
        wouldInsertCount,
        duplicateCount,
        invalidCount,
        osmForcedUnverifiedCount,
        samplePreview,
      });
      return;
    }

    // Live batch insert using server-only service-role client (RLS stays enabled on table)
    let phoneCol: 'public_phone' | 'phone' =
      req.body?.phoneColumnMode === 'phone' ? 'phone' : 'public_phone';
    const omittedOptionalCols = new Set<string>();

    const buildInsertPayload = (
      row: NormalizedServerBusinessRow,
      usePhoneCol: 'public_phone' | 'phone'
    ) => {
      const payload: Record<string, unknown> = {
        name: row.name,
        slug: row.slug,
        category: row.category,
        subcategory: row.subcategory,
        address: row.address,
        locality: row.locality,
        ward: row.ward,
        city: row.city || 'Bhopal',
        lat: row.lat,
        lng: row.lng,
        data_source: row.data_source,
        status: row.effectiveStatus,
        booking_enabled: row.booking_enabled,
      };
      payload[usePhoneCol] = row.public_phone;

      if (!omittedOptionalCols.has('opening_hours') && row.opening_hours !== null) {
        payload.opening_hours = row.opening_hours;
      }
      if (!omittedOptionalCols.has('verification_status') && row.verification_status !== null) {
        payload.verification_status = row.verification_status;
      }
      if (!omittedOptionalCols.has('is_demo') && row.is_demo) {
        payload.is_demo = true;
      }

      return payload;
    };

    const insertWithSchemaFallback = async (rowsToInsert: NormalizedServerBusinessRow[]) => {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const payloads = rowsToInsert.map((r) => buildInsertPayload(r, phoneCol));
        const result = await serviceClient.from('businesses').insert(payloads).select('id, slug');
        if (!result.error) {
          return result;
        }
        const msg = result.error.message;
        if (
          isMissingColumnErrorServer(msg, 'public_phone') ||
          isMissingColumnErrorServer(msg, 'phone')
        ) {
          phoneCol = phoneCol === 'public_phone' ? 'phone' : 'public_phone';
          continue;
        }
        let stripped = false;
        for (const optCol of ['opening_hours', 'verification_status', 'is_demo']) {
          if (!omittedOptionalCols.has(optCol) && isMissingColumnErrorServer(msg, optCol)) {
            omittedOptionalCols.add(optCol);
            stripped = true;
          }
        }
        if (stripped) continue;
        return result;
      }
      return {
        data: null,
        error: { message: 'Exceeded schema compatibility retry attempts' },
      };
    };

    const validRows = normalizedRows.filter((r) => !r.invalidReason);
    const failedRows: Array<{ rowNumber: number; name: string; error: string }> = normalizedRows
      .filter((r) => Boolean(r.invalidReason))
      .map((r) => ({
        rowNumber: r.rowNumber,
        name: r.name,
        error: r.invalidReason ?? 'Invalid row',
      }));

    let insertedCount = 0;
    let servicesInsertedCount = 0;
    let countersInsertedCount = 0;
    let productsInsertedCount = 0;
    let osmForcedUnverifiedCount = 0;

    if (validRows.length > 0) {
      const batchRes = await insertWithSchemaFallback(validRows);
      if (!batchRes.error && Array.isArray(batchRes.data)) {
        insertedCount = batchRes.data.length;
        osmForcedUnverifiedCount = validRows.filter((r) => r.isOsm).length;

        const idBySlug = new Map<string, string>();
        for (const item of batchRes.data as Array<{ id: string; slug?: string | null }>) {
          if (item.slug) idBySlug.set(item.slug.toLowerCase(), item.id);
        }

        for (const row of validRows) {
          const bizId = idBySlug.get(row.slug.toLowerCase());
          if (
            bizId &&
            (row.services.length > 0 || row.counters.length > 0 || row.products.length > 0)
          ) {
            const childCounts = await insertChildRecordsWithServiceRole(serviceClient, {
              businessId: bizId,
              services: row.services,
              counters: row.counters,
              products: row.products,
            });
            servicesInsertedCount += childCounts.services;
            countersInsertedCount += childCounts.counters;
            productsInsertedCount += childCounts.products;
          }
        }
      } else {
        // Isolate per-row failures (e.g., unique slug collision)
        for (const row of validRows) {
          const single = await insertWithSchemaFallback([row]);
          if (single.error) {
            failedRows.push({
              rowNumber: row.rowNumber,
              name: row.name,
              error: single.error.message.slice(0, 240),
            });
          } else {
            insertedCount += 1;
            if (row.isOsm) osmForcedUnverifiedCount += 1;
            const createdId = Array.isArray(single.data)
              ? (single.data[0] as { id?: string } | undefined)?.id
              : undefined;
            if (
              createdId &&
              (row.services.length > 0 || row.counters.length > 0 || row.products.length > 0)
            ) {
              const childCounts = await insertChildRecordsWithServiceRole(serviceClient, {
                businessId: createdId,
                services: row.services,
                counters: row.counters,
                products: row.products,
              });
              servicesInsertedCount += childCounts.services;
              countersInsertedCount += childCounts.counters;
              productsInsertedCount += childCounts.products;
            }
          }
        }
      }
    }

    res.json({
      ok: true,
      insertedCount,
      servicesInsertedCount,
      countersInsertedCount,
      productsInsertedCount,
      osmForcedUnverifiedCount,
      failedRows,
      detectedPhoneColumn: phoneCol,
    });
  });

  app.post('/api/admin/import/localities', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await verifyAdminImportRequest(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const cfg = getAdminImportConfig();
    const serviceClient = createServiceRoleSupabaseClient();
    if (!cfg.rlsBypassReady || !serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error:
          cfg.serviceRoleError ??
          'SUPABASE_SERVICE_ROLE_KEY is missing on the server. Add it to server Secrets (never VITE_) and restart.',
      });
      return;
    }

    const dryRun = Boolean(req.body?.dryRun);
    const rawRows: unknown[] | null = Array.isArray(req.body?.rows)
      ? (req.body.rows as unknown[])
      : null;
    if (!rawRows || rawRows.length === 0 || rawRows.length > (dryRun ? 1000 : 100)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_PAYLOAD',
        error: 'Request must include a valid rows array.',
      });
      return;
    }

    const payloads = rawRows
      .filter((r: unknown): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r: Record<string, unknown>, idx: number) => {
        const name = toTrimmedStringOrNull(r.name, 140) ?? '';
        const slug = slugifyServer(toTrimmedStringOrNull(r.slug, 140) || name);
        const lat = toFiniteCoordOrNull(r.lat, -90, 90);
        const lng = toFiniteCoordOrNull(r.lng, -180, 180);
        return {
          rowNumber:
            typeof r.rowNumber === 'number' && Number.isFinite(r.rowNumber)
              ? Math.floor(r.rowNumber)
              : idx + 2,
          record: {
            slug,
            name,
            ward: toTrimmedStringOrNull(r.ward, 60),
            city: toTrimmedStringOrNull(r.city, 100) ?? 'Bhopal',
            lat: lat !== null && lng !== null ? lat : null,
            lng: lat !== null && lng !== null ? lng : null,
            data_source:
              toTrimmedStringOrNull(r.data_source, 160) ?? 'bhopal_locality_import',
            is_active: true,
          },
        };
      });

    if (dryRun) {
      const { data: existing, error: probeErr } = await serviceClient
        .from('localities')
        .select('slug')
        .limit(2000);
      if (probeErr) {
        res.status(isMissingTableErrorServer(probeErr.message) ? 404 : 500).json({
          ok: false,
          code: isMissingTableErrorServer(probeErr.message)
            ? 'MISSING_LOCALITIES_TABLE'
            : 'LOCALITIES_PROBE_FAILED',
          error: probeErr.message.slice(0, 240),
        });
        return;
      }
      const existingSlugs = new Set(
        ((existing ?? []) as Array<{ slug?: string }>).map((e) => (e.slug ?? '').toLowerCase())
      );
      let wouldInsertCount = 0;
      let duplicateCount = 0;
      let invalidCount = 0;
      for (const item of payloads) {
        if (!item.record.name || !item.record.slug) invalidCount += 1;
        else if (existingSlugs.has(item.record.slug.toLowerCase())) duplicateCount += 1;
        else {
          existingSlugs.add(item.record.slug.toLowerCase());
          wouldInsertCount += 1;
        }
      }
      res.json({
        ok: true,
        dryRun: true,
        adminVerified: true,
        serviceRoleVerified: true,
        checkedCount: payloads.length,
        wouldInsertCount,
        duplicateCount,
        invalidCount,
      });
      return;
    }

    const { data, error } = await serviceClient
      .from('localities')
      .upsert(
        payloads.map((p) => p.record),
        { onConflict: 'slug', ignoreDuplicates: true }
      )
      .select('id');

    if (!error) {
      const inserted = Array.isArray(data) ? data.length : payloads.length;
      res.json({
        ok: true,
        insertedCount: inserted,
        skippedCount: Math.max(0, payloads.length - inserted),
        failedRows: [],
      });
      return;
    }

    if (isMissingTableErrorServer(error.message)) {
      res.status(404).json({
        ok: false,
        code: 'MISSING_LOCALITIES_TABLE',
        missingTable: true,
        error: 'public.localities table missing — run Phase 16A SQL migration first.',
      });
      return;
    }

    let insertedCount = 0;
    const failedRows: Array<{ rowNumber: number; name: string; error: string }> = [];
    for (const item of payloads) {
      const single = await serviceClient
        .from('localities')
        .upsert(item.record, { onConflict: 'slug', ignoreDuplicates: true })
        .select('id');
      if (single.error) {
        failedRows.push({
          rowNumber: item.rowNumber,
          name: item.record.name,
          error: single.error.message.slice(0, 240),
        });
      } else if (Array.isArray(single.data) && single.data.length > 0) {
        insertedCount += 1;
      }
    }

    res.json({
      ok: true,
      insertedCount,
      skippedCount: Math.max(0, payloads.length - insertedCount - failedRows.length),
      failedRows,
    });
  });

  app.post('/api/admin/import/log', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await verifyAdminImportRequest(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = createServiceRoleSupabaseClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key not configured.',
      });
      return;
    }

    const action = toTrimmedStringOrNull(req.body?.action, 100) ?? 'bulk_import_bhopal_businesses';
    const targetType =
      toTrimmedStringOrNull(req.body?.targetType ?? req.body?.targetTable, 60) ?? 'businesses';
    const targetId = toTrimmedStringOrNull(req.body?.targetId, 120);
    const details =
      req.body?.details && typeof req.body.details === 'object' && !Array.isArray(req.body.details)
        ? (req.body.details as Record<string, unknown>)
        : {};

    const primaryRes = await serviceClient.from('admin_logs').insert({
      actor_id: auth.userId,
      action,
      target_type: targetType,
      target_id: targetId,
      details,
    });

    if (primaryRes.error) {
      res.status(500).json({ ok: false, error: primaryRes.error.message.slice(0, 200) });
      return;
    }

    res.json({ ok: true });
  });

  registerGovernanceRoutes(app, {
    verifyAuthenticatedRole,
    getServiceClient: createServiceRoleSupabaseClient,
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { index: false }));
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartQ server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
