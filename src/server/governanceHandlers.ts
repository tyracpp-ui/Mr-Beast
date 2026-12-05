import type { Express, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BHOPAL_46_ENRICHED_BUSINESSES,
  BHOPAL_46_QUALITY_SUMMARY,
  BHOPAL_ENRICHED_BY_SLUG,
} from '../data/bhopalEnrichedDirectory.ts';
import {
  computePaidOrderRevenue,
  evaluateBusinessVerificationReadiness,
  isOsmListing,
} from '../lib/businessIntelligence.ts';
import {
  auditBusinessQuality,
  type FieldReviewStatus,
} from '../lib/businessQualityEngine.ts';
import { PUBLIC_DIRECTORY_DATA_SOURCE } from '../lib/osmSafety.ts';

export type GovernanceRole = 'customer' | 'business_owner' | 'staff' | 'admin';

export type GovernanceAuthResult =
  | { ok: true; userId: string; role: GovernanceRole; fullName: string | null }
  | { ok: false; status: number; code: string; error: string };

export interface GovernanceHandlerDeps {
  verifyAuthenticatedRole: (
    req: Request,
    allowedRoles?: readonly GovernanceRole[]
  ) => Promise<GovernanceAuthResult>;
  getServiceClient: () => SupabaseClient | null;
}

function toStrOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function maskContactEmail(email: string | null | undefined): string | null {
  const clean = toStrOrNull(email);
  if (!clean || !clean.includes('@')) return null;
  const [local, domain] = clean.split('@');
  if (!local || !domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function getIstDateString(ms: number = Date.now()): string {
  return new Date(ms + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function isTokenOnIstToday(token: Record<string, unknown>, todayIst: string): boolean {
  if (typeof token.queue_date === 'string' && token.queue_date.trim() !== '') {
    return token.queue_date.trim().slice(0, 10) === todayIst;
  }
  const createdMs = Date.parse(String(token.created_at ?? ''));
  return Number.isFinite(createdMs) && getIstDateString(createdMs) === todayIst;
}

function normalizeTokenRowForOwner(
  raw: Record<string, unknown>,
  profileMap: Map<string, { full_name: string | null; email: string | null }>,
  serviceMap: Map<string, { name: string; estimated_duration_min: number | null }>,
  counterMap: Map<string, { name: string }>
) {
  const custId = toStrOrNull(raw.customer_id);
  const profile = custId ? profileMap.get(custId) : undefined;
  const svcId = toStrOrNull(raw.service_id);
  const svc = svcId ? serviceMap.get(svcId) : undefined;
  const ctrId = toStrOrNull(raw.counter_id);
  const ctr = ctrId ? counterMap.get(ctrId) : undefined;
  const num = Math.max(0, Math.floor(toNum(raw.token_number, 0)));
  const isPriority =
    typeof raw.is_priority === 'boolean' ? raw.is_priority : toNum(raw.priority, 0) > 0;

  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    service_id: svcId,
    counter_id: ctrId,
    customer_id: custId,
    customer_name: profile?.full_name ?? (custId ? 'SmartQ Customer' : 'Walk-In Guest'),
    customer_email_masked: maskContactEmail(profile?.email),
    token_number: num,
    display_token: toStrOrNull(raw.display_token) ?? (num > 0 ? `#${num}` : '#—'),
    status: String(raw.status ?? 'waiting'),
    priority: isPriority ? 1 : 0,
    source: toStrOrNull(raw.source),
    qr_secret: toStrOrNull(raw.qr_secret),
    no_show_deadline: toStrOrNull(raw.no_show_deadline),
    status_reason: toStrOrNull(raw.status_reason ?? raw.cancel_reason),
    queue_date: toStrOrNull(raw.queue_date),
    called_at: toStrOrNull(raw.called_at),
    serving_started_at: toStrOrNull(raw.serving_started_at ?? raw.serving_at),
    completed_at: toStrOrNull(raw.completed_at),
    created_at: toStrOrNull(raw.created_at) ?? new Date().toISOString(),
    service_name: svc?.name ?? null,
    service_duration_minutes: svc?.estimated_duration_min ?? null,
    counter_name: ctr?.name ?? null,
  };
}

async function authorizeBusinessOwnerOrAdmin(
  serviceClient: SupabaseClient,
  businessId: string,
  auth: Extract<GovernanceAuthResult, { ok: true }>
): Promise<
  | { ok: true; business: Record<string, unknown> }
  | { ok: false; status: number; code: string; error: string }
> {
  const { data: biz, error } = await serviceClient
    .from('businesses')
    .select('*')
    .eq('id', businessId)
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, code: 'BUSINESS_LOOKUP_FAILED', error: error.message };
  }
  if (!biz) {
    return { ok: false, status: 404, code: 'BUSINESS_NOT_FOUND', error: 'Business not found.' };
  }
  const ownerId = toStrOrNull((biz as Record<string, unknown>).owner_id);
  if (auth.role !== 'admin' && (!ownerId || ownerId !== auth.userId)) {
    return {
      ok: false,
      status: 403,
      code: 'BUSINESS_OWNERSHIP_REQUIRED',
      error: 'Forbidden: you do not own this business.',
    };
  }
  return { ok: true, business: biz as Record<string, unknown> };
}

async function insertAdminLog(
  serviceClient: SupabaseClient,
  params: {
    actorId: string;
    action: string;
    targetType: string;
    targetId: string | null;
    details: Record<string, unknown>;
  }
) {
  const res = await serviceClient.from('admin_logs').insert({
    actor_id: params.actorId,
    action: params.action,
    target_type: params.targetType,
    target_id: params.targetId,
    details: params.details,
  });
  if (res.error) {
    console.warn('[SmartQ] admin_logs insert skipped:', res.error.message);
  }
}

export function createGovernanceHandlers(deps: GovernanceHandlerDeps) {
  const getBusinessDashboard = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['business_owner', 'admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const businessId = toStrOrNull(req.params.businessId);
    if (!businessId) {
      res.status(400).json({ ok: false, code: 'INVALID_BUSINESS_ID', error: 'Invalid business ID.' });
      return;
    }

    const ownership = await authorizeBusinessOwnerOrAdmin(serviceClient, businessId, auth);
    if (!ownership.ok) {
      res.status(ownership.status).json({ ok: false, code: ownership.code, error: ownership.error });
      return;
    }

    const rawDays = Number(req.query.days ?? 30);
    const windowDays = Number.isFinite(rawDays) ? Math.max(1, Math.min(365, Math.floor(rawDays))) : 30;
    const sinceIso = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();
    const todayIst = getIstDateString();

    const [tokensRes, ordersRes, servicesRes, countersRes] = await Promise.all([
      serviceClient
        .from('queue_tokens')
        .select('*')
        .eq('business_id', businessId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(1000),
      serviceClient
        .from('orders')
        .select('*')
        .eq('business_id', businessId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(500),
      serviceClient.from('services').select('*').eq('business_id', businessId),
      serviceClient.from('counters').select('*').eq('business_id', businessId),
    ]);

    if (tokensRes.error || ordersRes.error || servicesRes.error || countersRes.error) {
      const msg =
        tokensRes.error?.message ||
        ordersRes.error?.message ||
        servicesRes.error?.message ||
        countersRes.error?.message ||
        'Failed to query business operational data.';
      res.status(500).json({ ok: false, code: 'DASHBOARD_QUERY_FAILED', error: msg });
      return;
    }

    const rawTokens = (tokensRes.data ?? []) as Record<string, unknown>[];
    const rawOrders = (ordersRes.data ?? []) as Record<string, unknown>[];
    const rawServices = (servicesRes.data ?? []) as Record<string, unknown>[];
    const rawCounters = (countersRes.data ?? []) as Record<string, unknown>[];

    const customerIds = Array.from(
      new Set([
        ...rawTokens.map((t) => toStrOrNull(t.customer_id)).filter((v): v is string => Boolean(v)),
        ...rawOrders.map((o) => toStrOrNull(o.customer_id)).filter((v): v is string => Boolean(v)),
      ])
    );

    const profileMap = new Map<string, { full_name: string | null; email: string | null }>();
    if (customerIds.length > 0) {
      const { data: profilesData } = await serviceClient
        .from('profiles')
        .select('id, full_name, email')
        .in('id', customerIds);
      for (const p of (profilesData ?? []) as Record<string, unknown>[]) {
        profileMap.set(String(p.id), {
          full_name: toStrOrNull(p.full_name),
          email: toStrOrNull(p.email),
        });
      }
    }

    const serviceMap = new Map<string, { name: string; estimated_duration_min: number | null }>();
    for (const s of rawServices) {
      serviceMap.set(String(s.id), {
        name: toStrOrNull(s.name) ?? 'Service',
        estimated_duration_min: toNum(s.estimated_duration_min ?? s.estimated_duration_minutes, 0) || null,
      });
    }

    const counterMap = new Map<string, { name: string }>();
    for (const c of rawCounters) {
      counterMap.set(String(c.id), { name: toStrOrNull(c.name) ?? 'Counter' });
    }

    const mappedTokens = rawTokens.map((t) =>
      normalizeTokenRowForOwner(t, profileMap, serviceMap, counterMap)
    );

    const mappedOrders = rawOrders.map((o) => {
      const custId = toStrOrNull(o.customer_id) ?? '';
      const prof = custId ? profileMap.get(custId) : undefined;
      return {
        id: String(o.id),
        business_id: String(o.business_id),
        customer_id: custId,
        customer_name: prof?.full_name ?? (custId ? 'SmartQ Customer' : 'Customer'),
        customer_email_masked: maskContactEmail(prof?.email),
        items: Array.isArray(o.items) ? o.items : [],
        total_amount: Math.round(Math.max(0, toNum(o.total_amount, 0)) * 100) / 100,
        order_status: String(o.order_status ?? 'pending'),
        payment_method: String(o.payment_method ?? 'pay_later'),
        payment_status: String(o.payment_status ?? 'pending'),
        created_at: toStrOrNull(o.created_at) ?? new Date().toISOString(),
      };
    });

    const todayTokens = rawTokens.filter((t) => isTokenOnIstToday(t, todayIst));
    const activeTodayStatuses = new Set(['waiting', 'called', 'recalled', 'serving']);

    const { paidOrderCount, paidRevenue } = computePaidOrderRevenue(
      mappedOrders as Array<{ payment_status: 'pending' | 'paid' | 'failed' | 'refunded'; order_status: 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled'; total_amount: number }>
    );

    const serviceBreakdown = rawServices.map((s) => {
      const sId = String(s.id);
      const matching = mappedTokens.filter((t) => t.service_id === sId);
      return {
        serviceId: sId,
        serviceName: toStrOrNull(s.name) ?? 'Service',
        totalTokens: matching.length,
        completedTokens: matching.filter((t) => t.status === 'completed').length,
        activeTokens: matching.filter((t) => activeTodayStatuses.has(t.status)).length,
      };
    });

    const counterBreakdown = rawCounters.map((c) => {
      const cId = String(c.id);
      const matching = mappedTokens.filter((t) => t.counter_id === cId);
      return {
        counterId: cId,
        counterName: toStrOrNull(c.name) ?? 'Counter',
        isActive: typeof c.is_active === 'boolean' ? c.is_active : true,
        operatorId: toStrOrNull(c.operator_id),
        totalTokens: matching.length,
        completedTokens: matching.filter((t) => t.status === 'completed').length,
        activeTokens: matching.filter((t) => activeTodayStatuses.has(t.status)).length,
      };
    });

    res.json({
      ok: true,
      summary: {
        windowDays,
        totalCustomers: customerIds.length,
        todayBookings: todayTokens.length,
        activeQueueTokens: todayTokens.filter((t) => activeTodayStatuses.has(String(t.status))).length,
        completedVisits: mappedTokens.filter((t) => t.status === 'completed').length,
        cancelledBookings: mappedTokens.filter((t) => t.status === 'cancelled').length,
        noShows: mappedTokens.filter((t) => t.status === 'no_show').length,
        totalOrders: mappedOrders.length,
        paidOrderCount,
        paidRevenue,
      },
      isOsmUnverified: isOsmListing(ownership.business as { data_source?: string | null; verification_status?: string | null }),
      recentTokens: mappedTokens.slice(0, 60),
      recentOrders: mappedOrders.slice(0, 40),
      serviceBreakdown,
      counterBreakdown,
    });
  };

  const getBusinessCustomers = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['business_owner', 'admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const businessId = toStrOrNull(req.params.businessId);
    if (!businessId) {
      res.status(400).json({ ok: false, code: 'INVALID_BUSINESS_ID', error: 'Invalid business ID.' });
      return;
    }

    const ownership = await authorizeBusinessOwnerOrAdmin(serviceClient, businessId, auth);
    if (!ownership.ok) {
      res.status(ownership.status).json({ ok: false, code: ownership.code, error: ownership.error });
      return;
    }

    const [tokensRes, ordersRes] = await Promise.all([
      serviceClient
        .from('queue_tokens')
        .select('id, customer_id, status, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(2000),
      serviceClient
        .from('orders')
        .select('id, customer_id, order_status, payment_status, total_amount, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(1000),
    ]);

    if (tokensRes.error || ordersRes.error) {
      res.status(500).json({
        ok: false,
        code: 'CUSTOMER_QUERY_FAILED',
        error: tokensRes.error?.message || ordersRes.error?.message || 'Failed to load customers.',
      });
      return;
    }

    const aggMap = new Map<
      string,
      {
        customerId: string;
        totalTokens: number;
        completedVisits: number;
        cancelledTokens: number;
        noShows: number;
        totalOrders: number;
        totalPaidSpend: number;
        lastActivityAt: string | null;
      }
    >();

    const touch = (custId: string, createdAt: string | null) => {
      let item = aggMap.get(custId);
      if (!item) {
        item = {
          customerId: custId,
          totalTokens: 0,
          completedVisits: 0,
          cancelledTokens: 0,
          noShows: 0,
          totalOrders: 0,
          totalPaidSpend: 0,
          lastActivityAt: createdAt,
        };
        aggMap.set(custId, item);
      } else if (createdAt && (!item.lastActivityAt || createdAt > item.lastActivityAt)) {
        item.lastActivityAt = createdAt;
      }
      return item;
    };

    for (const row of (tokensRes.data ?? []) as Record<string, unknown>[]) {
      const custId = toStrOrNull(row.customer_id);
      if (!custId) continue;
      const item = touch(custId, toStrOrNull(row.created_at));
      item.totalTokens += 1;
      const st = String(row.status ?? '');
      if (st === 'completed') item.completedVisits += 1;
      if (st === 'cancelled') item.cancelledTokens += 1;
      if (st === 'no_show') item.noShows += 1;
    }

    for (const row of (ordersRes.data ?? []) as Record<string, unknown>[]) {
      const custId = toStrOrNull(row.customer_id);
      if (!custId) continue;
      const item = touch(custId, toStrOrNull(row.created_at));
      item.totalOrders += 1;
      if (row.payment_status === 'paid' && row.order_status !== 'cancelled') {
        item.totalPaidSpend = Math.round((item.totalPaidSpend + Math.max(0, toNum(row.total_amount, 0))) * 100) / 100;
      }
    }

    const custIds = Array.from(aggMap.keys());
    const profileMap = new Map<string, { full_name: string | null; email: string | null }>();
    if (custIds.length > 0) {
      const { data: profilesData } = await serviceClient
        .from('profiles')
        .select('id, full_name, email')
        .in('id', custIds);
      for (const p of (profilesData ?? []) as Record<string, unknown>[]) {
        profileMap.set(String(p.id), {
          full_name: toStrOrNull(p.full_name),
          email: toStrOrNull(p.email),
        });
      }
    }

    const customers = Array.from(aggMap.values())
      .map((item) => {
        const prof = profileMap.get(item.customerId);
        return {
          ...item,
          fullName: prof?.full_name ?? 'SmartQ Customer',
          maskedEmail: maskContactEmail(prof?.email),
        };
      })
      .sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''));

    res.json({ ok: true, customers });
  };

  const assignCounterStaff = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['business_owner', 'admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const businessId = toStrOrNull(req.params.businessId);
    const counterId = toStrOrNull(req.params.counterId);
    if (!businessId || !counterId) {
      res.status(400).json({ ok: false, code: 'INVALID_PARAMS', error: 'Business ID and counter ID are required.' });
      return;
    }

    const ownership = await authorizeBusinessOwnerOrAdmin(serviceClient, businessId, auth);
    if (!ownership.ok) {
      res.status(ownership.status).json({ ok: false, code: ownership.code, error: ownership.error });
      return;
    }

    const { data: counter, error: ctrErr } = await serviceClient
      .from('counters')
      .select('id, business_id, name')
      .eq('id', counterId)
      .eq('business_id', businessId)
      .maybeSingle();

    if (ctrErr) {
      res.status(500).json({ ok: false, code: 'COUNTER_LOOKUP_FAILED', error: ctrErr.message });
      return;
    }
    if (!counter) {
      res.status(404).json({ ok: false, code: 'COUNTER_NOT_FOUND', error: 'Counter not found for this business.' });
      return;
    }

    const operatorEmail = toStrOrNull(req.body?.operatorEmail)?.toLowerCase() ?? null;
    let nextOperatorId: string | null = null;
    let operatorName: string | null = null;

    if (operatorEmail) {
      const { data: staffProfile, error: profErr } = await serviceClient
        .from('profiles')
        .select('id, email, full_name, role')
        .ilike('email', operatorEmail)
        .maybeSingle();

      if (profErr) {
        res.status(500).json({ ok: false, code: 'STAFF_LOOKUP_FAILED', error: profErr.message });
        return;
      }
      if (!staffProfile) {
        res.status(404).json({
          ok: false,
          code: 'STAFF_NOT_FOUND',
          error: `No SmartQ account found for "${operatorEmail}".`,
        });
        return;
      }
      const staffRole = String((staffProfile as Record<string, unknown>).role ?? '').toLowerCase();
      if (staffRole !== 'staff') {
        res.status(400).json({
          ok: false,
          code: 'STAFF_ROLE_REQUIRED',
          error: 'Assigned operator account must have the staff role.',
        });
        return;
      }
      nextOperatorId = String((staffProfile as Record<string, unknown>).id);
      operatorName = toStrOrNull((staffProfile as Record<string, unknown>).full_name);
    }

    const { data: updated, error: updErr } = await serviceClient
      .from('counters')
      .update({ operator_id: nextOperatorId })
      .eq('id', counterId)
      .eq('business_id', businessId)
      .select('*')
      .single();

    if (updErr) {
      res.status(500).json({ ok: false, code: 'COUNTER_UPDATE_FAILED', error: updErr.message });
      return;
    }

    res.json({
      ok: true,
      counter: updated,
      operatorName,
    });
  };

  const reviewBusiness = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const businessId = toStrOrNull(req.params.businessId);
    const decision = toStrOrNull(req.body?.decision)?.toLowerCase();
    const note = toStrOrNull(req.body?.note)?.slice(0, 500) ?? null;

    if (!businessId || (decision !== 'approve' && decision !== 'reject')) {
      res.status(400).json({ ok: false, code: 'INVALID_REVIEW_REQUEST', error: 'Decision must be approve or reject.' });
      return;
    }

    const { data: biz, error: bizErr } = await serviceClient
      .from('businesses')
      .select('*')
      .eq('id', businessId)
      .maybeSingle();

    if (bizErr) {
      res.status(500).json({ ok: false, code: 'BUSINESS_LOOKUP_FAILED', error: bizErr.message });
      return;
    }
    if (!biz) {
      res.status(404).json({ ok: false, code: 'BUSINESS_NOT_FOUND', error: 'Business not found.' });
      return;
    }

    const bizRec = biz as Record<string, unknown>;

    if (decision === 'approve') {
      const [servicesRes, countersRes] = await Promise.all([
        serviceClient.from('services').select('id, is_active').eq('business_id', businessId),
        serviceClient.from('counters').select('id, is_active').eq('business_id', businessId),
      ]);

      const activeServicesCount = ((servicesRes.data ?? []) as Array<{ is_active?: boolean }>).filter(
        (s) => s.is_active !== false
      ).length;
      const activeCountersCount = ((countersRes.data ?? []) as Array<{ is_active?: boolean }>).filter(
        (c) => c.is_active !== false
      ).length;

      const readiness = evaluateBusinessVerificationReadiness({
        business: {
          owner_id: toStrOrNull(bizRec.owner_id),
          data_source: toStrOrNull(bizRec.data_source),
          verification_status: toStrOrNull(bizRec.verification_status),
          status: toStrOrNull(bizRec.status),
          supports_smartq_booking: Boolean(bizRec.booking_enabled),
        },
        activeServicesCount,
        activeCountersCount,
      });

      if (!readiness.canApprove) {
        res.status(400).json({
          ok: false,
          code: readiness.isOsmSource ? 'OSM_LISTING_NON_BOOKABLE' : 'BUSINESS_NOT_READY',
          error: `Cannot approve for SmartQ booking: ${readiness.blockingReasons.join('; ')}.`,
          readiness,
        });
        return;
      }
    }

    const updatePayload =
      decision === 'approve'
        ? {
            status: 'bookable',
            booking_enabled: true,
            verification_status: 'verified',
          }
        : {
            status: 'rejected',
            booking_enabled: false,
            verification_status: 'rejected',
          };

    const { data: updated, error: updErr } = await serviceClient
      .from('businesses')
      .update(updatePayload)
      .eq('id', businessId)
      .select('*')
      .single();

    if (updErr) {
      res.status(500).json({ ok: false, code: 'REVIEW_UPDATE_FAILED', error: updErr.message });
      return;
    }

    await insertAdminLog(serviceClient, {
      actorId: auth.userId,
      action: decision === 'approve' ? 'approve_business' : 'reject_business',
      targetType: 'businesses',
      targetId: businessId,
      details: {
        business_name: bizRec.name,
        previous_status: bizRec.status,
        new_status: updatePayload.status,
        booking_enabled: updatePayload.booking_enabled,
        note,
      },
    });

    res.json({ ok: true, business: updated });
  };

  const assignBusinessOwnership = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const businessId = toStrOrNull(req.params.businessId);
    const ownerEmail = toStrOrNull(req.body?.ownerEmail)?.toLowerCase();
    if (!businessId || !ownerEmail) {
      res.status(400).json({ ok: false, code: 'INVALID_REQUEST', error: 'Business ID and owner email are required.' });
      return;
    }

    const { data: biz, error: bizErr } = await serviceClient
      .from('businesses')
      .select('*')
      .eq('id', businessId)
      .maybeSingle();

    if (bizErr) {
      res.status(500).json({ ok: false, code: 'BUSINESS_LOOKUP_FAILED', error: bizErr.message });
      return;
    }
    if (!biz) {
      res.status(404).json({ ok: false, code: 'BUSINESS_NOT_FOUND', error: 'Business not found.' });
      return;
    }

    const { data: ownerProf, error: profErr } = await serviceClient
      .from('profiles')
      .select('id, email, full_name, role')
      .ilike('email', ownerEmail)
      .maybeSingle();

    if (profErr) {
      res.status(500).json({ ok: false, code: 'PROFILE_LOOKUP_FAILED', error: profErr.message });
      return;
    }
    if (!ownerProf) {
      res.status(404).json({ ok: false, code: 'OWNER_NOT_FOUND', error: `No account found for "${ownerEmail}".` });
      return;
    }

    const targetRole = String((ownerProf as Record<string, unknown>).role ?? '').toLowerCase();
    if (targetRole !== 'business_owner' && targetRole !== 'admin') {
      res.status(400).json({
        ok: false,
        code: 'OWNER_ROLE_REQUIRED',
        error: 'Target account must have role business_owner or admin.',
      });
      return;
    }

    const ownerId = String((ownerProf as Record<string, unknown>).id);
    const { data: updated, error: updErr } = await serviceClient
      .from('businesses')
      .update({ owner_id: ownerId })
      .eq('id', businessId)
      .select('*')
      .single();

    if (updErr) {
      res.status(500).json({ ok: false, code: 'OWNERSHIP_UPDATE_FAILED', error: updErr.message });
      return;
    }

    await insertAdminLog(serviceClient, {
      actorId: auth.userId,
      action: 'assign_business_ownership',
      targetType: 'businesses',
      targetId: businessId,
      details: {
        business_name: (biz as Record<string, unknown>).name,
        previous_owner_id: (biz as Record<string, unknown>).owner_id ?? null,
        new_owner_id: ownerId,
        new_owner_email: ownerEmail,
      },
    });

    res.json({ ok: true, business: updated });
  };

  const getAdminOverview = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const todayIst = getIstDateString();
    const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [profilesRes, businessesRes, tokensRes] = await Promise.all([
      serviceClient
        .from('profiles')
        .select('id, email, full_name, role, is_demo, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      serviceClient
        .from('businesses')
        .select('id, name, status, locality, data_source, verification_status, owner_id, booking_enabled')
        .limit(500),
      serviceClient
        .from('queue_tokens')
        .select('id, business_id, customer_id, status, queue_date, created_at')
        .gte('created_at', sevenDaysAgoIso)
        .limit(3000),
    ]);

    if (profilesRes.error || businessesRes.error || tokensRes.error) {
      res.status(500).json({
        ok: false,
        code: 'ADMIN_OVERVIEW_FAILED',
        error:
          profilesRes.error?.message ||
          businessesRes.error?.message ||
          tokensRes.error?.message ||
          'Failed to load platform governance metrics.',
      });
      return;
    }

    const users = ((profilesRes.data ?? []) as Record<string, unknown>[]).map((u) => ({
      id: String(u.id),
      fullName: toStrOrNull(u.full_name) ?? 'SmartQ Member',
      email: toStrOrNull(u.email) ?? '',
      role: String(u.role ?? 'customer'),
      isDemo: Boolean(u.is_demo),
      createdAt: toStrOrNull(u.created_at) ?? new Date().toISOString(),
    }));

    const businesses = (businessesRes.data ?? []) as Record<string, unknown>[];
    const bizNameMap = new Map<string, string>();
    let osmListingsCount = 0;
    for (const b of businesses) {
      bizNameMap.set(String(b.id), toStrOrNull(b.name) ?? 'Business');
      if (isOsmListing(b as { data_source?: string | null; verification_status?: string | null })) {
        osmListingsCount += 1;
      }
    }

    const rawTokens = (tokensRes.data ?? []) as Record<string, unknown>[];
    const activeStatuses = new Set(['waiting', 'called', 'recalled', 'serving']);

    const liveQueuesByBiz = new Map<
      string,
      { businessId: string; businessName: string; activeCount: number; completedToday: number }
    >();
    const custStats = new Map<
      string,
      { customerId: string; total: number; failures: number }
    >();

    for (const t of rawTokens) {
      const bId = String(t.business_id);
      const st = String(t.status ?? '');
      if (isTokenOnIstToday(t, todayIst)) {
        let entry = liveQueuesByBiz.get(bId);
        if (!entry) {
          entry = {
            businessId: bId,
            businessName: bizNameMap.get(bId) ?? 'Business',
            activeCount: 0,
            completedToday: 0,
          };
          liveQueuesByBiz.set(bId, entry);
        }
        if (activeStatuses.has(st)) entry.activeCount += 1;
        if (st === 'completed') entry.completedToday += 1;
      }

      const cId = toStrOrNull(t.customer_id);
      if (cId) {
        let cs = custStats.get(cId);
        if (!cs) {
          cs = { customerId: cId, total: 0, failures: 0 };
          custStats.set(cId, cs);
        }
        cs.total += 1;
        if (st === 'cancelled' || st === 'no_show') cs.failures += 1;
      }
    }

    const userMap = new Map(users.map((u) => [u.id, u]));
    const abuseSignals = Array.from(custStats.values())
      .filter((cs) => cs.failures >= 3 && cs.failures / cs.total >= 0.5)
      .map((cs) => {
        const u = userMap.get(cs.customerId);
        return {
          subjectType: 'customer' as const,
          subjectId: cs.customerId,
          subjectName: u?.fullName ?? 'Customer Account',
          reason: `${cs.failures} of ${cs.total} tokens cancelled or marked no-show in 7 days`,
          severity: cs.failures >= 5 ? ('high' as const) : ('medium' as const),
        };
      })
      .slice(0, 20);

    const liveQueueMonitor = Array.from(liveQueuesByBiz.values())
      .filter((q) => q.activeCount > 0 || q.completedToday > 0)
      .sort((a, b) => b.activeCount - a.activeCount || b.completedToday - a.completedToday)
      .slice(0, 25);

    res.json({
      ok: true,
      osmListingsCount,
      users,
      liveQueueMonitor,
      abuseSignals,
    });
  };

  const updateUserRole = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const userId = toStrOrNull(req.params.userId);
    const nextRole = toStrOrNull(req.body?.role)?.toLowerCase() as GovernanceRole | undefined;
    if (!userId || !nextRole || !['customer', 'business_owner', 'staff', 'admin'].includes(nextRole)) {
      res.status(400).json({ ok: false, code: 'INVALID_ROLE', error: 'Valid user ID and role are required.' });
      return;
    }

    if (userId === auth.userId && nextRole !== 'admin') {
      res.status(400).json({
        ok: false,
        code: 'SELF_DEMOTION_BLOCKED',
        error: 'Admins cannot demote their own active admin session.',
      });
      return;
    }

    const { data: existing, error: lookupErr } = await serviceClient
      .from('profiles')
      .select('id, email, full_name, role')
      .eq('id', userId)
      .maybeSingle();

    if (lookupErr) {
      res.status(500).json({ ok: false, code: 'PROFILE_LOOKUP_FAILED', error: lookupErr.message });
      return;
    }
    if (!existing) {
      res.status(404).json({ ok: false, code: 'USER_NOT_FOUND', error: 'User profile not found.' });
      return;
    }

    const { data: updated, error: updErr } = await serviceClient
      .from('profiles')
      .update({ role: nextRole })
      .eq('id', userId)
      .select('id, email, full_name, role, is_demo, created_at')
      .single();

    if (updErr) {
      res.status(500).json({ ok: false, code: 'ROLE_UPDATE_FAILED', error: updErr.message });
      return;
    }

    await insertAdminLog(serviceClient, {
      actorId: auth.userId,
      action: 'update_user_role',
      targetType: 'profiles',
      targetId: userId,
      details: {
        previous_role: (existing as Record<string, unknown>).role,
        new_role: nextRole,
        email: (existing as Record<string, unknown>).email,
      },
    });

    res.json({ ok: true, user: updated });
  };

  /**
   * GET /api/admin/data-governance/overview
   * Admin-only governance console data for the 46 audited Bhopal public directory businesses.
   * Gracefully operates before AND after manual execution of the enrichment SQL migration.
   */
  const getDataGovernanceOverview = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const serviceClient = deps.getServiceClient();
    const liveBusinessBySlug = new Map<
      string,
      {
        id: string;
        status: string | null;
        verification_status: string | null;
        booking_enabled: boolean;
        owner_id: string | null;
      }
    >();
    const persistedReviewsByKey = new Map<
      string,
      { review_status: FieldReviewStatus; reviewed_at: string | null; notes: string | null }
    >();

    let migrationApplied = false;
    let liveDirectoryRowCount = 0;

    if (serviceClient) {
      const { data: liveRows } = await serviceClient
        .from('businesses')
        .select('id, slug, status, verification_status, booking_enabled, owner_id')
        .eq('data_source', PUBLIC_DIRECTORY_DATA_SOURCE)
        .limit(200);

      if (Array.isArray(liveRows)) {
        liveDirectoryRowCount = liveRows.length;
        for (const row of liveRows as Array<Record<string, unknown>>) {
          const slug = toStrOrNull(row.slug);
          if (!slug) continue;
          liveBusinessBySlug.set(slug, {
            id: String(row.id),
            status: toStrOrNull(row.status),
            verification_status: toStrOrNull(row.verification_status),
            booking_enabled: Boolean(row.booking_enabled),
            owner_id: toStrOrNull(row.owner_id),
          });
        }
      }

      const liveIds = Array.from(liveBusinessBySlug.values()).map((b) => b.id);
      if (liveIds.length > 0) {
        const { data: evidenceRows, error: evErr } = await serviceClient
          .from('business_field_evidence')
          .select('business_id, field_name, review_status, reviewed_at, notes')
          .in('business_id', liveIds)
          .limit(2000);

        if (!evErr && Array.isArray(evidenceRows)) {
          migrationApplied = true;
          const slugById = new Map<string, string>();
          for (const [slug, meta] of liveBusinessBySlug.entries()) {
            slugById.set(meta.id, slug);
          }
          for (const ev of evidenceRows as Array<Record<string, unknown>>) {
            const bId = toStrOrNull(ev.business_id);
            const fName = toStrOrNull(ev.field_name);
            const slug = bId ? slugById.get(bId) : null;
            if (!slug || !fName) continue;
            const rawStatus = toStrOrNull(ev.review_status);
            const reviewStatus: FieldReviewStatus =
              rawStatus === 'accepted' || rawStatus === 'rejected' || rawStatus === 'needs_review'
                ? rawStatus
                : 'pending';
            persistedReviewsByKey.set(`${slug}::${fName}`, {
              review_status: reviewStatus,
              reviewed_at: toStrOrNull(ev.reviewed_at),
              notes: toStrOrNull(ev.notes),
            });
          }
        }
      }
    }

    const records = BHOPAL_46_ENRICHED_BUSINESSES.map((rec) => {
      const audit = auditBusinessQuality(rec);
      const liveMeta = liveBusinessBySlug.get(rec.slug) ?? null;

      const evidence = rec.field_evidence.map((ev) => {
        const persisted = persistedReviewsByKey.get(`${rec.slug}::${ev.field_name}`);
        return {
          ...ev,
          review_status: persisted?.review_status ?? ev.review_status,
          reviewed_at: persisted?.reviewed_at ?? null,
          notes: persisted?.notes ?? ev.notes ?? null,
        };
      });

      return {
        slug: rec.slug,
        liveBusinessId: liveMeta?.id ?? null,
        name: rec.name,
        category: rec.category,
        subcategory: rec.subcategory,
        locality: rec.locality,
        pin_code: rec.pin_code,
        phone: rec.phone,
        secondary_phone: rec.secondary_phone,
        public_email: rec.public_email,
        whatsapp_number: rec.whatsapp_number,
        website: rec.website,
        source_url: rec.source_url,
        hasVerifiedCoordinates: audit.hasVerifiedCoordinates,
        hasVerifiedHours: audit.hasVerifiedHours,
        mediaCount: rec.media_assets.length,
        publicServicesCount: rec.public_services.length,
        qualityStatus: audit.qualityStatus,
        confidenceScore: audit.confidenceScore,
        completenessScore: audit.completenessScore,
        missingFields: audit.missingFields,
        conflictFields: audit.conflictFields,
        issues: audit.issues,
        lastVerifiedAt: audit.lastVerifiedAt,
        securityInvariantOk: liveMeta
          ? liveMeta.booking_enabled === false &&
            liveMeta.owner_id === null &&
            liveMeta.status === 'unverified'
          : true,
        evidence,
      };
    });

    res.json({
      ok: true,
      migrationApplied,
      liveDirectoryRowCount,
      summary: BHOPAL_46_QUALITY_SUMMARY,
      records,
    });
  };

  /**
   * POST /api/admin/data-governance/review-field
   * Admin-only controlled field-level evidence review (accept / reject / needs_review).
   * Strictly NEVER modifies booking_enabled, status, verification_status, or owner_id.
   */
  const reviewFieldEvidence = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const auth = await deps.verifyAuthenticatedRole(req, ['admin']);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }

    const slug = toStrOrNull(req.body?.slug);
    const fieldName = toStrOrNull(req.body?.fieldName);
    const reviewStatus = toStrOrNull(req.body?.reviewStatus)?.toLowerCase();
    const reviewNotes = toStrOrNull(req.body?.reviewNotes)?.slice(0, 500) ?? null;

    if (
      !slug ||
      !fieldName ||
      !reviewStatus ||
      !['accepted', 'rejected', 'needs_review'].includes(reviewStatus)
    ) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_EVIDENCE_REVIEW',
        error: 'Valid slug, fieldName, and reviewStatus (accepted, rejected, needs_review) are required.',
      });
      return;
    }

    const auditedRecord = BHOPAL_ENRICHED_BY_SLUG[slug];
    if (!auditedRecord) {
      res.status(404).json({
        ok: false,
        code: 'DIRECTORY_RECORD_NOT_FOUND',
        error: `No audited Bhopal directory record found for slug "${slug}".`,
      });
      return;
    }

    const matchingEvidence = auditedRecord.field_evidence.find((e) => e.field_name === fieldName);
    if (!matchingEvidence) {
      res.status(404).json({
        ok: false,
        code: 'EVIDENCE_FIELD_NOT_FOUND',
        error: `Field "${fieldName}" is not present in audited evidence for "${slug}".`,
      });
      return;
    }

    const serviceClient = deps.getServiceClient();
    if (!serviceClient) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_SERVICE_ROLE_KEY',
        error: 'Server service-role key is not configured.',
      });
      return;
    }

    const reviewedAt = new Date().toISOString();
    let persistedToEvidenceTable = false;
    let targetBusinessId: string | null = null;
    let persistenceNotice: string | null = null;

    const { data: bizRow } = await serviceClient
      .from('businesses')
      .select('id, data_source, owner_id')
      .eq('slug', slug)
      .eq('data_source', PUBLIC_DIRECTORY_DATA_SOURCE)
      .is('owner_id', null)
      .maybeSingle();

    if (bizRow && (bizRow as Record<string, unknown>).id) {
      targetBusinessId = String((bizRow as Record<string, unknown>).id);
      const updatePayload: Record<string, unknown> = {
        review_status: reviewStatus,
        reviewed_by: auth.userId,
        reviewed_at: reviewedAt,
      };
      if (reviewNotes !== null) {
        updatePayload.notes = reviewNotes;
      }

      const { error: evErr } = await serviceClient
        .from('business_field_evidence')
        .update(updatePayload)
        .eq('business_id', targetBusinessId)
        .eq('field_name', fieldName);

      if (!evErr) {
        persistedToEvidenceTable = true;
      } else {
        persistenceNotice =
          'Review logged to admin_logs. Apply the enrichment schema & data SQL migrations in Supabase to persist field-level evidence status.';
      }
    } else {
      persistenceNotice =
        'Review logged to admin_logs. Matching unowned directory row not yet present in public.businesses.';
    }

    await insertAdminLog(serviceClient, {
      actorId: auth.userId,
      action: 'review_directory_field_evidence',
      targetType: 'business_field_evidence',
      targetId: targetBusinessId,
      details: {
        slug,
        business_name: auditedRecord.name,
        field_name: fieldName,
        review_status: reviewStatus,
        review_notes: reviewNotes,
        persisted_to_evidence_table: persistedToEvidenceTable,
        booking_enabled_modified: false,
      },
    });

    res.json({
      ok: true,
      slug,
      fieldName,
      reviewStatus: reviewStatus as FieldReviewStatus,
      reviewedAt,
      persistedToEvidenceTable,
      persistenceNotice,
    });
  };

  return {
    getBusinessDashboard,
    getBusinessCustomers,
    assignCounterStaff,
    reviewBusiness,
    assignBusinessOwnership,
    getAdminOverview,
    updateUserRole,
    getDataGovernanceOverview,
    reviewFieldEvidence,
  };
}

export function registerGovernanceRoutes(app: Express, deps: GovernanceHandlerDeps): void {
  const handlers = createGovernanceHandlers(deps);

  app.get('/api/business/:businessId/dashboard', handlers.getBusinessDashboard);
  app.get('/api/business/:businessId/customers', handlers.getBusinessCustomers);
  app.post('/api/business/:businessId/counters/:counterId/assign-staff', handlers.assignCounterStaff);

  app.get('/api/admin/overview', handlers.getAdminOverview);
  app.get('/api/admin/data-governance/overview', handlers.getDataGovernanceOverview);
  app.post('/api/admin/data-governance/review-field', handlers.reviewFieldEvidence);
  app.post('/api/admin/businesses/:businessId/review', handlers.reviewBusiness);
  app.post('/api/admin/businesses/:businessId/ownership', handlers.assignBusinessOwnership);
  app.post('/api/admin/users/:userId/role', handlers.updateUserRole);
}
