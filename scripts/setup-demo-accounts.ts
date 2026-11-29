/**
 * SMARTQ 2.0 — Phase 16A Secure Demo Account Provisioning Script
 *
 * Creates or updates the 3 real Supabase Auth demo accounts (Customer, Shop Owner, Admin)
 * and syncs their `public.profiles` rows with `is_demo = true` and exact database-backed roles.
 *
 * SECURITY:
 * - Reads ALL credentials exclusively from server-side environment variables.
 * - NEVER hardcodes passwords or keys in source code.
 * - NEVER logs passwords to stdout/stderr.
 *
 * Usage:
 *   Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *   DEMO_CUSTOMER_EMAIL, DEMO_CUSTOMER_PASSWORD,
 *   DEMO_OWNER_EMAIL, DEMO_OWNER_PASSWORD,
 *   DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD in your local/server environment, then run:
 *     npx tsx scripts/setup-demo-accounts.ts
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

interface DemoAccountSpec {
  key: 'customer' | 'business_owner' | 'admin';
  emailEnv: string;
  passwordEnv: string;
  fullName: string;
  locality: string;
}

const DEMO_SPECS: DemoAccountSpec[] = [
  {
    key: 'customer',
    emailEnv: 'DEMO_CUSTOMER_EMAIL',
    passwordEnv: 'DEMO_CUSTOMER_PASSWORD',
    fullName: '[Demo] Aarav Sharma (Customer)',
    locality: 'MP Nagar',
  },
  {
    key: 'business_owner',
    emailEnv: 'DEMO_OWNER_EMAIL',
    passwordEnv: 'DEMO_OWNER_PASSWORD',
    fullName: '[Demo] Priya Verma (Shop Owner)',
    locality: 'MP Nagar',
  },
  {
    key: 'admin',
    emailEnv: 'DEMO_ADMIN_EMAIL',
    passwordEnv: 'DEMO_ADMIN_PASSWORD',
    fullName: '[Demo] SmartQ Admin Sandbox',
    locality: 'MP Nagar',
  },
];

async function run() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment. Aborting without changes.'
    );
    process.exit(1);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });

  if (listErr) {
    console.error('Failed to list Supabase Auth users:', listErr.message);
    process.exit(1);
  }

  const existingUsers = listData?.users ?? [];

  for (const spec of DEMO_SPECS) {
    const email = (process.env[spec.emailEnv] || '').trim().toLowerCase();
    const password = (process.env[spec.passwordEnv] || '').trim();

    if (!email || !password) {
      console.log(
        `[SKIP] ${spec.key}: set both ${spec.emailEnv} and ${spec.passwordEnv} to provision this account.`
      );
      continue;
    }

    if (password.length < 10) {
      console.error(
        `[ERROR] ${spec.key}: ${spec.passwordEnv} must be at least 10 characters long.`
      );
      process.exit(1);
    }

    const existing = existingUsers.find((u) => (u.email || '').toLowerCase() === email);
    let userId: string;

    if (existing) {
      const { data: updated, error: updateErr } = await adminClient.auth.admin.updateUserById(
        existing.id,
        {
          password,
          email_confirm: true,
          user_metadata: {
            full_name: spec.fullName,
            role: spec.key,
            is_demo: true,
          },
        }
      );

      if (updateErr || !updated.user) {
        console.error(`[ERROR] Could not update ${spec.key} (${email}):`, updateErr?.message);
        process.exit(1);
      }

      userId = updated.user.id;
      console.log(`[UPDATED] ${spec.key} Auth user: ${email} (${userId})`);
    } else {
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: spec.fullName,
          role: spec.key,
          is_demo: true,
        },
      });

      if (createErr || !created.user) {
        console.error(`[ERROR] Could not create ${spec.key} (${email}):`, createErr?.message);
        process.exit(1);
      }

      userId = created.user.id;
      console.log(`[CREATED] ${spec.key} Auth user: ${email} (${userId})`);
    }

    // Sync public.profiles with verified role and is_demo flag (falls back if is_demo column not migrated yet)
    const primaryUpsert = await adminClient.from('profiles').upsert(
      {
        id: userId,
        email,
        full_name: spec.fullName,
        role: spec.key,
        is_demo: true,
        locality: spec.locality,
        city: 'Bhopal',
      },
      { onConflict: 'id' }
    );

    if (primaryUpsert.error && primaryUpsert.error.message.includes('is_demo')) {
      const fallbackUpsert = await adminClient.from('profiles').upsert(
        {
          id: userId,
          email,
          full_name: spec.fullName,
          role: spec.key,
        },
        { onConflict: 'id' }
      );
      if (fallbackUpsert.error) {
        console.error(
          `[ERROR] Could not upsert public.profiles for ${spec.key}:`,
          fallbackUpsert.error.message
        );
        process.exit(1);
      }
      console.log(
        `[SYNCED] public.profiles (${spec.key}) without is_demo column — run Phase 16A migration to enable is_demo.`
      );
    } else if (primaryUpsert.error) {
      console.error(
        `[ERROR] Could not upsert public.profiles for ${spec.key}:`,
        primaryUpsert.error.message
      );
      process.exit(1);
    } else {
      console.log(`[SYNCED] public.profiles (${spec.key}, is_demo=true)`);
    }
  }

  console.log('\nDone. Next step: run supabase/migrations/20261128_phase16a_bhopal_demo_seed.sql in Supabase SQL Editor.');
}

void run();
