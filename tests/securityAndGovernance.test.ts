import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Request, Response } from 'express';
import {
  createGovernanceHandlers,
  maskContactEmail,
  type GovernanceAuthResult,
  type GovernanceRole,
} from '../src/server/governanceHandlers';

type Row = Record<string, unknown>;

interface MockDbState {
  businesses: Row[];
  services: Row[];
  counters: Row[];
  queue_tokens: Row[];
  orders: Row[];
  profiles: Row[];
  admin_logs: Row[];
}

function createMockSupabase(state: MockDbState): SupabaseClient {
  const tableMap: Record<keyof MockDbState, Row[]> = state;

  const makeQuery = (table: keyof MockDbState) => {
    let rows = tableMap[table].map((r) => ({ ...r }));
    let pendingInsert: Row | Row[] | null = null;
    let pendingUpdate: Row | null = null;

    const applyFilter = (pred: (r: Row) => boolean) => {
      rows = rows.filter(pred);
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        applyFilter((r) => r[col] === val);
        return builder;
      },
      ilike: (col: string, val: string) => {
        const needle = val.replace(/%/g, '').toLowerCase();
        applyFilter((r) => String(r[col] ?? '').toLowerCase() === needle);
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        applyFilter((r) => vals.includes(r[col]));
        return builder;
      },
      gte: (col: string, val: string) => {
        applyFilter((r) => String(r[col] ?? '') >= val);
        return builder;
      },
      order: () => builder,
      limit: (n: number) => {
        rows = rows.slice(0, n);
        return builder;
      },
      insert: (payload: Row | Row[]) => {
        pendingInsert = payload;
        return builder;
      },
      update: (patch: Row) => {
        pendingUpdate = patch;
        return builder;
      },
      maybeSingle: async () => {
        if (pendingUpdate && rows.length > 0) {
          const targetId = rows[0].id;
          const idx = tableMap[table].findIndex((r) => r.id === targetId);
          if (idx >= 0) {
            tableMap[table][idx] = { ...tableMap[table][idx], ...pendingUpdate };
            return { data: { ...tableMap[table][idx] }, error: null };
          }
        }
        return { data: rows[0] ?? null, error: null };
      },
      single: async () => {
        if (pendingUpdate) {
          if (rows.length === 0) return { data: null, error: { message: 'No row updated' } };
          const targetId = rows[0].id;
          const idx = tableMap[table].findIndex((r) => r.id === targetId);
          if (idx >= 0) {
            tableMap[table][idx] = { ...tableMap[table][idx], ...pendingUpdate };
            return { data: { ...tableMap[table][idx] }, error: null };
          }
        }
        return rows[0]
          ? { data: rows[0], error: null }
          : { data: null, error: { message: 'Row not found' } };
      },
      then: (resolve: (value: { data: Row[]; error: null }) => void) => {
        if (pendingInsert) {
          const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          for (const item of items) {
            tableMap[table].push({ id: `gen-${tableMap[table].length + 1}`, ...item });
          }
          resolve({ data: items, error: null });
          return;
        }
        if (pendingUpdate) {
          const updatedIds = new Set(rows.map((r) => r.id));
          tableMap[table] = tableMap[table].map((r) =>
            updatedIds.has(r.id) ? { ...r, ...pendingUpdate } : r
          );
          resolve({ data: tableMap[table].filter((r) => updatedIds.has(r.id)), error: null });
          return;
        }
        resolve({ data: rows, error: null });
      },
    };
    return builder;
  };

  return {
    from: (table: keyof MockDbState) => makeQuery(table),
  } as unknown as SupabaseClient;
}

function createMockRes() {
  const result = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as Record<string, unknown> | null,
  };
  const res = {
    setHeader(key: string, val: string) {
      result.headers[key] = val;
    },
    status(code: number) {
      result.statusCode = code;
      return res;
    },
    json(payload: Record<string, unknown>) {
      result.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, result };
}

function createAuthVerifier(actor: { userId: string; role: GovernanceRole } | null) {
  return async (
    _req: Request,
    allowedRoles?: readonly GovernanceRole[]
  ): Promise<GovernanceAuthResult> => {
    if (!actor) {
      return { ok: false, status: 401, code: 'UNAUTHORIZED', error: 'Sign-in required.' };
    }
    if (allowedRoles && !allowedRoles.includes(actor.role)) {
      return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Insufficient role.' };
    }
    return { ok: true, userId: actor.userId, role: actor.role, fullName: 'Test Actor' };
  };
}

function makeSeedState(): MockDbState {
  const nowIso = new Date().toISOString();
  return {
    businesses: [
      {
        id: 'biz-owner-a',
        owner_id: 'owner-a',
        name: 'Care Clinic A',
        status: 'bookable',
        data_source: 'smartq_merchant',
        booking_enabled: true,
        verification_status: 'verified',
      },
      {
        id: 'biz-osm',
        owner_id: null,
        name: 'OSM Pharmacy',
        status: 'unverified',
        data_source: 'osm_overpass',
        booking_enabled: false,
        verification_status: 'unverified',
      },
      {
        id: 'biz-unready',
        owner_id: 'owner-a',
        name: 'Draft Merchant',
        status: 'pending',
        data_source: 'smartq_merchant',
        booking_enabled: false,
        verification_status: 'pending',
      },
    ],
    services: [
      { id: 'svc-1', business_id: 'biz-owner-a', name: 'OPD', estimated_duration_min: 15, is_active: true },
      { id: 'svc-osm', business_id: 'biz-osm', name: 'Pharmacy', estimated_duration_min: 5, is_active: true },
    ],
    counters: [
      { id: 'ctr-1', business_id: 'biz-owner-a', name: 'Counter 1', is_active: true, operator_id: null },
      { id: 'ctr-osm', business_id: 'biz-osm', name: 'Counter 1', is_active: true, operator_id: null },
    ],
    queue_tokens: [
      {
        id: 'tok-1',
        business_id: 'biz-owner-a',
        service_id: 'svc-1',
        counter_id: 'ctr-1',
        customer_id: 'cust-1',
        token_number: 1,
        display_token: '#1',
        status: 'completed',
        is_priority: false,
        created_at: nowIso,
      },
      {
        id: 'tok-2',
        business_id: 'biz-owner-a',
        service_id: 'svc-1',
        counter_id: 'ctr-1',
        customer_id: 'cust-1',
        token_number: 2,
        display_token: '#2',
        status: 'waiting',
        is_priority: true,
        created_at: nowIso,
      },
    ],
    orders: [
      {
        id: 'ord-paid',
        business_id: 'biz-owner-a',
        customer_id: 'cust-1',
        items: [],
        total_amount: 500,
        order_status: 'completed',
        payment_method: 'pay_now_sandbox',
        payment_status: 'paid',
        created_at: nowIso,
      },
      {
        id: 'ord-pending',
        business_id: 'biz-owner-a',
        customer_id: 'cust-1',
        items: [],
        total_amount: 800,
        order_status: 'pending',
        payment_method: 'pay_later',
        payment_status: 'pending',
        created_at: nowIso,
      },
    ],
    profiles: [
      { id: 'cust-1', full_name: 'Priya Sharma', email: 'priya.sharma@example.com', role: 'customer', is_demo: false, created_at: nowIso },
      { id: 'staff-1', full_name: 'Ravi Operator', email: 'ravi.staff@example.com', role: 'staff', is_demo: false, created_at: nowIso },
      { id: 'owner-a', full_name: 'Owner A', email: 'ownera@example.com', role: 'business_owner', is_demo: false, created_at: nowIso },
      { id: 'admin-1', full_name: 'Super Admin', email: 'admin@example.com', role: 'admin', is_demo: false, created_at: nowIso },
    ],
    admin_logs: [],
  };
}

test('maskContactEmail protects customer email addresses', () => {
  assert.equal(maskContactEmail('priya.sharma@example.com'), 'pr***@example.com');
  assert.equal(maskContactEmail('a@b.in'), 'a***@b.in');
  assert.equal(maskContactEmail('invalid'), null);
});

test('getBusinessDashboard denies unrelated owners & customers and serves owner with paid-only revenue', async () => {
  const state = makeSeedState();
  const db = createMockSupabase(state);

  // 1. Unrelated owner -> 403
  const unrelatedHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: createAuthVerifier({ userId: 'owner-b', role: 'business_owner' }),
    getServiceClient: () => db,
  });
  const res1 = createMockRes();
  await unrelatedHandlers.getBusinessDashboard(
    { params: { businessId: 'biz-owner-a' }, query: {} } as unknown as Request,
    res1.res
  );
  assert.equal(res1.result.statusCode, 403);
  assert.equal(res1.result.body?.code, 'BUSINESS_OWNERSHIP_REQUIRED');

  // 2. Customer -> 403
  const customerHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: createAuthVerifier({ userId: 'cust-1', role: 'customer' }),
    getServiceClient: () => db,
  });
  const res2 = createMockRes();
  await customerHandlers.getBusinessDashboard(
    { params: { businessId: 'biz-owner-a' }, query: {} } as unknown as Request,
    res2.res
  );
  assert.equal(res2.result.statusCode, 403);

  // 3. Valid owner -> 200 with resolved customer name, masked email & paid-only revenue
  const ownerHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: createAuthVerifier({ userId: 'owner-a', role: 'business_owner' }),
    getServiceClient: () => db,
  });
  const res3 = createMockRes();
  await ownerHandlers.getBusinessDashboard(
    { params: { businessId: 'biz-owner-a' }, query: { days: '30' } } as unknown as Request,
    res3.res
  );
  assert.equal(res3.result.statusCode, 200);
  assert.equal(res3.result.body?.ok, true);
  const summary = res3.result.body?.summary as Record<string, unknown>;
  assert.equal(summary.totalCustomers, 1);
  assert.equal(summary.paidOrderCount, 1);
  assert.equal(summary.paidRevenue, 500);
  const recentTokens = res3.result.body?.recentTokens as Row[];
  assert.equal(recentTokens[0]?.customer_name, 'Priya Sharma');
  assert.equal(recentTokens[0]?.customer_email_masked, 'pr***@example.com');
});

test('assignCounterStaff enforces staff role and ownership', async () => {
  const state = makeSeedState();
  const db = createMockSupabase(state);
  const ownerHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: createAuthVerifier({ userId: 'owner-a', role: 'business_owner' }),
    getServiceClient: () => db,
  });

  // Non-staff email rejected
  const badRes = createMockRes();
  await ownerHandlers.assignCounterStaff(
    {
      params: { businessId: 'biz-owner-a', counterId: 'ctr-1' },
      body: { operatorEmail: 'priya.sharma@example.com' },
    } as unknown as Request,
    badRes.res
  );
  assert.equal(badRes.result.statusCode, 400);
  assert.equal(badRes.result.body?.code, 'STAFF_ROLE_REQUIRED');

  // Valid staff email succeeds
  const okRes = createMockRes();
  await ownerHandlers.assignCounterStaff(
    {
      params: { businessId: 'biz-owner-a', counterId: 'ctr-1' },
      body: { operatorEmail: 'ravi.staff@example.com' },
    } as unknown as Request,
    okRes.res
  );
  assert.equal(okRes.result.statusCode, 200);
  assert.equal((okRes.result.body?.counter as Row).operator_id, 'staff-1');
});

test('admin reviewBusiness enforces OSM & readiness guardrails and updateUserRole blocks self-demotion', async () => {
  const state = makeSeedState();
  const db = createMockSupabase(state);
  const adminHandlers = createGovernanceHandlers({
    verifyAuthenticatedRole: createAuthVerifier({ userId: 'admin-1', role: 'admin' }),
    getServiceClient: () => db,
  });

  // Approving OSM listing is blocked
  const osmRes = createMockRes();
  await adminHandlers.reviewBusiness(
    { params: { businessId: 'biz-osm' }, body: { decision: 'approve' } } as unknown as Request,
    osmRes.res
  );
  assert.equal(osmRes.result.statusCode, 400);
  assert.equal(osmRes.result.body?.code, 'OSM_LISTING_NON_BOOKABLE');

  // Approving merchant lacking service/counter is blocked
  const unreadyRes = createMockRes();
  await adminHandlers.reviewBusiness(
    { params: { businessId: 'biz-unready' }, body: { decision: 'approve' } } as unknown as Request,
    unreadyRes.res
  );
  assert.equal(unreadyRes.result.statusCode, 400);
  assert.equal(unreadyRes.result.body?.code, 'BUSINESS_NOT_READY');

  // Ready merchant approval succeeds and writes admin_logs
  state.services.push({ id: 'svc-u', business_id: 'biz-unready', name: 'Desk', is_active: true });
  state.counters.push({ id: 'ctr-u', business_id: 'biz-unready', name: 'C1', is_active: true });
  const readyRes = createMockRes();
  await adminHandlers.reviewBusiness(
    {
      params: { businessId: 'biz-unready' },
      body: { decision: 'approve', note: 'Verified documents' },
    } as unknown as Request,
    readyRes.res
  );
  assert.equal(readyRes.result.statusCode, 200);
  assert.equal((readyRes.result.body?.business as Row).status, 'bookable');
  assert.equal(state.admin_logs.length, 1);
  assert.equal(state.admin_logs[0]?.actor_id, 'admin-1');
  assert.equal(state.admin_logs[0]?.target_type, 'businesses');
  assert.equal(state.admin_logs[0]?.target_id, 'biz-unready');
  assert.equal('admin_id' in (state.admin_logs[0] ?? {}), false);
  assert.equal('target_table' in (state.admin_logs[0] ?? {}), false);

  // Admin self-demotion blocked
  const selfRes = createMockRes();
  await adminHandlers.updateUserRole(
    { params: { userId: 'admin-1' }, body: { role: 'customer' } } as unknown as Request,
    selfRes.res
  );
  assert.equal(selfRes.result.statusCode, 400);
  assert.equal(selfRes.result.body?.code, 'SELF_DEMOTION_BLOCKED');

  // Updating another user role succeeds and audit-logs
  const roleRes = createMockRes();
  await adminHandlers.updateUserRole(
    { params: { userId: 'cust-1' }, body: { role: 'staff' } } as unknown as Request,
    roleRes.res
  );
  assert.equal(roleRes.result.statusCode, 200);
  assert.equal((roleRes.result.body?.user as Row).role, 'staff');
  assert.equal(state.admin_logs.length, 2);
  assert.equal(state.admin_logs[1]?.actor_id, 'admin-1');
  assert.equal(state.admin_logs[1]?.target_type, 'profiles');
  assert.equal(state.admin_logs[1]?.target_id, 'cust-1');
  assert.equal('admin_id' in (state.admin_logs[1] ?? {}), false);
  assert.equal('target_table' in (state.admin_logs[1] ?? {}), false);
});
