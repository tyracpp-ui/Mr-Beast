import type { User } from '@supabase/supabase-js';
import type { BusinessDiscoveryItem, UserProfile } from '../services/types';

export type DemoRoleKey = 'customer' | 'business_owner' | 'admin';

export interface DemoAvailabilityStatus {
  supabaseConfigured: boolean;
  customerReady: boolean;
  ownerReady: boolean;
  adminReady: boolean;
  adminPasscodeRequired: boolean;
  anyDemoReady: boolean;
}

export interface DemoSignInResponse {
  ok: boolean;
  access_token?: string;
  refresh_token?: string;
  role?: DemoRoleKey;
  email?: string;
  full_name?: string | null;
  isDemo?: boolean;
  code?: string;
  error?: string;
}

export const DEMO_DATA_SOURCE_MARKER = 'smartq_demo_sandbox';

export function isDemoIdentity(user: User | null, profile: UserProfile | null): boolean {
  if (profile?.is_demo) return true;
  const meta = user?.user_metadata as Record<string, unknown> | undefined;
  if (meta?.is_demo === true) return true;
  const email = (profile?.email || user?.email || '').trim().toLowerCase();
  return email.endsWith('@smartq.local') || email.endsWith('@demo.smartq.local');
}

export function isDemoBusiness(
  business: Pick<BusinessDiscoveryItem, 'is_demo' | 'data_source' | 'name' | 'verification_status'> | null | undefined
): boolean {
  if (!business) return false;
  if (business.is_demo) return true;
  if ((business.data_source ?? '').toLowerCase() === DEMO_DATA_SOURCE_MARKER) return true;
  if ((business.verification_status ?? '').toLowerCase() === 'demo_sandbox') return true;
  return business.name.trim().toLowerCase().startsWith('[demo]');
}

export async function fetchDemoAvailability(): Promise<DemoAvailabilityStatus> {
  try {
    const res = await fetch('/api/demo/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        supabaseConfigured: false,
        customerReady: false,
        ownerReady: false,
        adminReady: false,
        adminPasscodeRequired: true,
        anyDemoReady: false,
      };
    }
    const data = (await res.json()) as Partial<DemoAvailabilityStatus>;
    const customerReady = Boolean(data.customerReady);
    const ownerReady = Boolean(data.ownerReady);
    const adminReady = Boolean(data.adminReady);
    return {
      supabaseConfigured: Boolean(data.supabaseConfigured),
      customerReady,
      ownerReady,
      adminReady,
      adminPasscodeRequired: data.adminPasscodeRequired !== false,
      anyDemoReady: customerReady || ownerReady || adminReady,
    };
  } catch {
    return {
      supabaseConfigured: false,
      customerReady: false,
      ownerReady: false,
      adminReady: false,
      adminPasscodeRequired: true,
      anyDemoReady: false,
    };
  }
}

export async function requestDemoSignIn(params: {
  role: DemoRoleKey;
  adminPasscode?: string;
}): Promise<DemoSignInResponse> {
  try {
    const res = await fetch('/api/demo/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        role: params.role,
        ...(params.role === 'admin' ? { adminPasscode: params.adminPasscode ?? '' } : {}),
      }),
    });

    const body = (await res.json().catch(() => ({}))) as DemoSignInResponse;
    if (!res.ok) {
      return {
        ok: false,
        code: body.code,
        error: body.error || `Demo sign-in failed (HTTP ${res.status}).`,
      };
    }

    return { ...body, ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach SmartQ demo authentication service. Ensure the server is running.',
    };
  }
}
