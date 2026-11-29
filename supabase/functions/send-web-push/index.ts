// Supabase Edge Function: send-web-push
// Dispatches real VAPID-signed Web Push notifications for newly inserted rows
// in public.notifications (triggered by a Supabase Database Webhook) or for
// an authenticated user's own test push request.
//
// Required Supabase Function Secrets (set via `supabase secrets set`):
//   VAPID_PUBLIC_KEY
//   VAPID_PRIVATE_KEY
//   VAPID_SUBJECT (e.g. mailto:alerts@smartq.app)
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//   PUSH_WEBHOOK_SECRET (shared secret for Database Webhook header x-smartq-webhook-secret)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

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

function sanitizeActionUrl(raw: unknown): string {
  if (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return '/notifications';
}

function timingSafeMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:alerts@smartq.app';
  const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return new Response(
      JSON.stringify({
        delivered: false,
        configured: false,
        reason: 'VAPID or Supabase service role secrets are not configured.',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const providedSecret = req.headers.get('x-smartq-webhook-secret') ?? '';
  if (!webhookSecret || !timingSafeMatch(providedSecret, webhookSecret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized webhook caller' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = (await req.json().catch(() => null)) as {
    record?: {
      id?: string;
      user_id?: string;
      category?: string;
      event_type?: string;
      title?: string;
      body?: string;
      action_url?: string | null;
    };
  } | null;

  const record = body?.record;
  if (!record?.id || !record?.user_id || !record?.title || !record?.body) {
    return new Response(JSON.stringify({ error: 'Invalid notification record payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Respect user push preference unless essential security notification
  if (record.category !== 'security') {
    const { data: prefs } = await supabase
      .from('notification_preferences')
      .select('push_enabled')
      .eq('user_id', record.user_id)
      .maybeSingle();

    if (prefs && prefs.push_enabled === false) {
      return new Response(JSON.stringify({ delivered: false, skipped: 'push_disabled' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  const { data: subs, error: subsError } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failure_count')
    .eq('user_id', record.user_id)
    .eq('is_active', true)
    .limit(10);

  if (subsError || !subs || subs.length === 0) {
    return new Response(JSON.stringify({ delivered: false, sentCount: 0 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const pushPayload = JSON.stringify({
    notification_id: record.id,
    event_type: record.event_type ?? 'notification',
    title: record.title,
    body: record.body,
    action_url: sanitizeActionUrl(record.action_url),
    tag: `smartq-${record.event_type ?? 'alert'}`,
  });

  let sentCount = 0;
  let deactivatedCount = 0;

  for (const sub of subs) {
    if (!isSafePushEndpoint(sub.endpoint)) {
      await supabase
        .from('push_subscriptions')
        .update({ is_active: false, last_error: 'Rejected non-allowlisted push endpoint' })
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
        pushPayload,
        { TTL: 300 }
      );
      sentCount += 1;
      await supabase
        .from('push_subscriptions')
        .update({ last_used_at: new Date().toISOString(), failure_count: 0, last_error: null })
        .eq('id', sub.id);
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode ?? 0;
      const errMessage = err instanceof Error ? err.message.slice(0, 200) : 'Push send failed';
      if (statusCode === 404 || statusCode === 410) {
        await supabase
          .from('push_subscriptions')
          .update({
            is_active: false,
            failure_count: (sub.failure_count ?? 0) + 1,
            last_error: `Expired subscription (${statusCode})`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', sub.id);
        deactivatedCount += 1;
      } else {
        await supabase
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

  if (sentCount > 0) {
    await supabase
      .from('notifications')
      .update({ push_dispatched_at: new Date().toISOString() })
      .eq('id', record.id);
  }

  return new Response(
    JSON.stringify({ delivered: sentCount > 0, sentCount, deactivatedCount }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
});
