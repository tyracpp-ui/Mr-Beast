-- ============================================================================
-- SmartQ 2.0 — Phase 16: Complete Push Notification System (Review-Ready SQL)
--   1. public.notifications (in-app notification centre + deduplication)
--   2. public.notification_preferences (per-user category & push settings)
--   3. public.push_subscriptions (secure Web Push subscription storage)
--   4. Strict RLS policies & immutability guards
--   5. Server-side trigger-based notification generation for Customer, Business
--      Owner, and Staff events (queue_tokens, orders, businesses, counters)
--   6. Hardened SECURITY DEFINER RPCs (mark read, mark all read, ETA alerts)
--   7. Supabase Realtime publication inclusion for public.notifications
--
-- IMPORTANT:
--   Review this SQL migration against your live Supabase project before running.
--   This file has NOT been executed automatically.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. TABLES & INDEXES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_scope text NOT NULL DEFAULT 'customer'
    CHECK (role_scope IN ('customer', 'business_owner', 'staff', 'admin', 'system')),
  category text NOT NULL
    CHECK (category IN ('queue', 'eta', 'priority', 'order', 'staff', 'owner', 'security', 'promotional')),
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  action_url text,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  entity_type text,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  push_dispatched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_safe_action_url CHECK (
    action_url IS NULL OR (action_url LIKE '/%' AND action_url NOT LIKE '//%')
  )
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE is_read = false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_dedupe
  ON public.notifications (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  queue_updates boolean NOT NULL DEFAULT true,
  eta_alerts boolean NOT NULL DEFAULT true,
  order_updates boolean NOT NULL DEFAULT true,
  promotional_updates boolean NOT NULL DEFAULT false,
  push_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
  last_error text,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_https_endpoint CHECK (endpoint LIKE 'https://%'),
  CONSTRAINT push_subscriptions_user_endpoint_unique UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_active
  ON public.push_subscriptions (user_id, is_active)
  WHERE is_active = true;

-- ----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (STRICT OWNERSHIP, NO PERMISSIVE CLIENT INSERTS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- notifications: users can only read and mark-read their own rows
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_update_read_own ON public.notifications;
CREATE POLICY notifications_update_read_own
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Enforce that authenticated direct UPDATEs on public.notifications can ONLY touch is_read/read_at
CREATE OR REPLACE FUNCTION public.guard_notification_client_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.role_scope IS DISTINCT FROM OLD.role_scope
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.event_type IS DISTINCT FROM OLD.event_type
      OR NEW.title IS DISTINCT FROM OLD.title
      OR NEW.body IS DISTINCT FROM OLD.body
      OR NEW.action_url IS DISTINCT FROM OLD.action_url
      OR NEW.business_id IS DISTINCT FROM OLD.business_id
      OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
      OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
      OR NEW.metadata IS DISTINCT FROM OLD.metadata
      OR NEW.dedupe_key IS DISTINCT FROM OLD.dedupe_key
      OR NEW.push_dispatched_at IS DISTINCT FROM OLD.push_dispatched_at
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'Only read status fields may be updated by clients.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_notification_client_update ON public.notifications;
CREATE TRIGGER trg_guard_notification_client_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notification_client_update();

-- notification_preferences: strict user ownership
DROP POLICY IF EXISTS notification_preferences_select_own ON public.notification_preferences;
CREATE POLICY notification_preferences_select_own
  ON public.notification_preferences
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notification_preferences_insert_own ON public.notification_preferences;
CREATE POLICY notification_preferences_insert_own
  ON public.notification_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS notification_preferences_update_own ON public.notification_preferences;
CREATE POLICY notification_preferences_update_own
  ON public.notification_preferences
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- push_subscriptions: strict user ownership
DROP POLICY IF EXISTS push_subscriptions_select_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_own
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS push_subscriptions_insert_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_insert_own
  ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS push_subscriptions_update_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_update_own
  ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS push_subscriptions_delete_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_delete_own
  ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. INTERNAL SERVER-SIDE NOTIFICATION GENERATOR (NOT CALLABLE BY CLIENTS)
--    Respects user category preferences; NEVER suppresses security alerts.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_notification(
  p_user_id uuid,
  p_role_scope text,
  p_category text,
  p_event_type text,
  p_title text,
  p_body text,
  p_action_url text DEFAULT NULL,
  p_business_id uuid DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_dedupe_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prefs public.notification_preferences;
  v_allowed boolean := true;
  v_safe_url text := NULL;
  v_inserted_id uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Essential security/account notifications are never suppressed
  IF p_category <> 'security' THEN
    SELECT * INTO v_prefs
    FROM public.notification_preferences
    WHERE user_id = p_user_id;

    IF FOUND THEN
      IF p_category IN ('queue', 'priority') AND v_prefs.queue_updates = false THEN
        v_allowed := false;
      ELSIF p_category = 'eta' AND v_prefs.eta_alerts = false THEN
        v_allowed := false;
      ELSIF p_category = 'order' AND v_prefs.order_updates = false THEN
        v_allowed := false;
      ELSIF p_category = 'promotional' AND v_prefs.promotional_updates = false THEN
        v_allowed := false;
      END IF;
    ELSE
      -- Promotional notifications default to opt-in (false)
      IF p_category = 'promotional' THEN
        v_allowed := false;
      END IF;
    END IF;
  END IF;

  IF NOT v_allowed THEN
    RETURN NULL;
  END IF;

  IF p_action_url IS NOT NULL AND p_action_url LIKE '/%' AND p_action_url NOT LIKE '//%' THEN
    v_safe_url := p_action_url;
  END IF;

  INSERT INTO public.notifications (
    user_id,
    role_scope,
    category,
    event_type,
    title,
    body,
    action_url,
    business_id,
    entity_type,
    entity_id,
    metadata,
    dedupe_key
  )
  VALUES (
    p_user_id,
    p_role_scope,
    p_category,
    p_event_type,
    left(p_title, 160),
    left(p_body, 400),
    v_safe_url,
    p_business_id,
    p_entity_type,
    p_entity_id,
    COALESCE(p_metadata, '{}'::jsonb),
    p_dedupe_key
  )
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_inserted_id;

  RETURN v_inserted_id;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_notification(
  uuid, text, text, text, text, text, text, uuid, text, uuid, jsonb, text
) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. EVENT TRIGGERS: QUEUE TOKENS, ORDERS, BUSINESSES, COUNTERS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_on_queue_token_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_biz record;
  v_counter_name text;
  v_is_priority boolean := COALESCE(NEW.priority, 0) > 0;
  v_token_label text := COALESCE(NULLIF(trim(NEW.display_token), ''), '#' || COALESCE(NEW.token_number::text, '0'));
  v_op record;
BEGIN
  SELECT id, owner_id, name, slug
  INTO v_biz
  FROM public.businesses
  WHERE id = NEW.business_id;

  IF NEW.counter_id IS NOT NULL THEN
    SELECT name INTO v_counter_name
    FROM public.counters
    WHERE id = NEW.counter_id;
  END IF;

  -- A. New token booked
  IF TG_OP = 'INSERT' THEN
    IF NEW.customer_id IS NOT NULL THEN
      PERFORM public.enqueue_notification(
        NEW.customer_id,
        'customer',
        CASE WHEN v_is_priority THEN 'priority' ELSE 'queue' END,
        CASE WHEN v_is_priority THEN 'priority_booking_confirmed' ELSE 'booking_confirmed' END,
        CASE
          WHEN v_is_priority THEN 'Senior Priority Token ' || v_token_label || ' Confirmed'
          ELSE 'Token ' || v_token_label || ' Confirmed'
        END,
        CASE
          WHEN v_is_priority THEN
            'Your Senior Citizen Priority token ' || v_token_label || ' at ' || COALESCE(v_biz.name, 'SmartQ Business') || ' is confirmed under fair priority scheduling.'
          ELSE
            'Your digital queue token ' || v_token_label || ' at ' || COALESCE(v_biz.name, 'SmartQ Business') || ' is confirmed. Track live ETA in My Tokens.'
        END,
        '/tokens',
        NEW.business_id,
        'queue_token',
        NEW.id,
        jsonb_build_object('display_token', v_token_label, 'priority', COALESCE(NEW.priority, 0)),
        'token:' || NEW.id::text || ':booked'
      );
    END IF;

    -- Notify business owner strictly for their own business
    IF v_biz.owner_id IS NOT NULL AND v_biz.owner_id IS DISTINCT FROM NEW.customer_id THEN
      PERFORM public.enqueue_notification(
        v_biz.owner_id,
        'business_owner',
        CASE WHEN v_is_priority THEN 'priority' ELSE 'owner' END,
        CASE WHEN v_is_priority THEN 'owner_new_priority_booking' ELSE 'owner_new_booking' END,
        CASE
          WHEN v_is_priority THEN 'New Senior Priority Token: ' || v_token_label
          ELSE 'New Queue Booking: ' || v_token_label
        END,
        CASE
          WHEN v_is_priority THEN
            'A Senior Citizen Priority token (' || v_token_label || ') joined ' || COALESCE(v_biz.name, 'your queue') || '.'
          ELSE
            'Token ' || v_token_label || ' joined today''s queue at ' || COALESCE(v_biz.name, 'your business') || '.'
        END,
        '/business/queue',
        NEW.business_id,
        'queue_token',
        NEW.id,
        jsonb_build_object('display_token', v_token_label, 'priority', COALESCE(NEW.priority, 0)),
        'owner:token:' || NEW.id::text || ':booked'
      );
    END IF;

    -- Notify assigned staff operator(s) scoped strictly to this business & counter
    FOR v_op IN
      SELECT DISTINCT c.operator_id
      FROM public.counters c
      WHERE c.business_id = NEW.business_id
        AND c.operator_id IS NOT NULL
        AND COALESCE(c.is_active, true) = true
        AND (NEW.counter_id IS NULL OR c.id = NEW.counter_id)
    LOOP
      IF v_op.operator_id IS DISTINCT FROM NEW.customer_id
         AND v_op.operator_id IS DISTINCT FROM v_biz.owner_id THEN
        PERFORM public.enqueue_notification(
          v_op.operator_id,
          'staff',
          'staff',
          CASE WHEN v_is_priority THEN 'staff_new_priority_token' ELSE 'staff_new_token' END,
          CASE
            WHEN v_is_priority THEN 'Priority Token Waiting: ' || v_token_label
            ELSE 'New Token in Queue: ' || v_token_label
          END,
          'Token ' || v_token_label || ' is waiting for your assigned counter at ' || COALESCE(v_biz.name, 'your business') || '.',
          '/staff',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label, 'counter_id', NEW.counter_id),
          'staff:token:' || NEW.id::text || ':' || v_op.operator_id::text || ':booked'
        );
      END IF;
    END LOOP;

    RETURN NEW;
  END IF;

  -- B. Token status transitions
  IF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.customer_id IS NOT NULL THEN
      IF NEW.status = 'called' THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          CASE WHEN v_is_priority THEN 'priority' ELSE 'queue' END,
          'token_called',
          'Your Turn! Token ' || v_token_label || ' Called',
          'Please proceed to ' || COALESCE(v_counter_name, 'the service counter') || ' at ' || COALESCE(v_biz.name, 'the business') || ' and show your Token QR.',
          '/tokens',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label, 'counter_name', v_counter_name),
          'token:' || NEW.id::text || ':called:' || COALESCE(extract(epoch FROM NEW.called_at)::bigint::text, '1')
        );
      ELSIF NEW.status = 'recalled' THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          CASE WHEN v_is_priority THEN 'priority' ELSE 'queue' END,
          'token_recalled',
          'Final Call: Token ' || v_token_label || ' Recalled',
          'Please report immediately to ' || COALESCE(v_counter_name, 'the counter') || ' at ' || COALESCE(v_biz.name, 'the business') || ' before the grace timer expires.',
          '/tokens',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label, 'counter_name', v_counter_name),
          'token:' || NEW.id::text || ':recalled:' || COALESCE(extract(epoch FROM NEW.called_at)::bigint::text, '1')
        );
      ELSIF NEW.status = 'serving' THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          'queue',
          'service_started',
          'Service Started for ' || v_token_label,
          'You are now being served at ' || COALESCE(v_counter_name, COALESCE(v_biz.name, 'the counter')) || '.',
          '/tokens',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label),
          'token:' || NEW.id::text || ':serving'
        );
      ELSIF NEW.status = 'completed' THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          'queue',
          'service_completed',
          'Visit Completed (' || v_token_label || ')',
          'Your visit at ' || COALESCE(v_biz.name, 'SmartQ Business') || ' is complete. View full details in My History.',
          '/history',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label),
          'token:' || NEW.id::text || ':completed'
        );
      ELSIF NEW.status = 'cancelled' THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          'queue',
          'booking_cancelled',
          'Token ' || v_token_label || ' Cancelled',
          COALESCE(NULLIF(trim(NEW.status_reason), ''), 'Your queue booking at ' || COALESCE(v_biz.name, 'SmartQ Business') || ' was cancelled.'),
          '/history',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label),
          'token:' || NEW.id::text || ':cancelled'
        );
      ELSIF NEW.status = 'no_show' THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          'queue',
          'booking_no_show',
          'Token ' || v_token_label || ' Marked No-Show',
          COALESCE(NULLIF(trim(NEW.status_reason), ''), 'You did not arrive before the grace period ended at ' || COALESCE(v_biz.name, 'SmartQ Business') || '.'),
          '/history',
          NEW.business_id,
          'queue_token',
          NEW.id,
          jsonb_build_object('display_token', v_token_label),
          'token:' || NEW.id::text || ':no_show'
        );
      END IF;
    END IF;

    -- Owner alert on customer cancellation or no-show
    IF v_biz.owner_id IS NOT NULL AND NEW.status IN ('cancelled', 'no_show') THEN
      PERFORM public.enqueue_notification(
        v_biz.owner_id,
        'business_owner',
        'owner',
        'owner_token_' || NEW.status::text,
        'Token ' || v_token_label || ' ' || initcap(replace(NEW.status::text, '_', ' ')),
        'Queue update at ' || COALESCE(v_biz.name, 'your business') || ': token ' || v_token_label || ' changed to ' || NEW.status::text || '.',
        '/business/queue',
        NEW.business_id,
        'queue_token',
        NEW.id,
        jsonb_build_object('display_token', v_token_label, 'status', NEW.status),
        'owner:token:' || NEW.id::text || ':' || NEW.status::text
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_queue_token_change ON public.queue_tokens;
CREATE TRIGGER trg_notify_on_queue_token_change
  AFTER INSERT OR UPDATE ON public.queue_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_queue_token_change();

-- Orders notification trigger
CREATE OR REPLACE FUNCTION public.notify_on_order_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_biz record;
  v_short_id text := upper(substr(NEW.id::text, 1, 8));
  v_title text;
  v_body text;
  v_event text;
BEGIN
  SELECT id, owner_id, name INTO v_biz
  FROM public.businesses
  WHERE id = NEW.business_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.customer_id IS NOT NULL THEN
      PERFORM public.enqueue_notification(
        NEW.customer_id,
        'customer',
        'order',
        'order_confirmed',
        'Order #' || v_short_id || ' Placed',
        'Your order of ₹' || round(COALESCE(NEW.total_amount, 0), 2)::text || ' at ' || COALESCE(v_biz.name, 'SmartQ Shop') || ' has been received.',
        '/orders',
        NEW.business_id,
        'order',
        NEW.id,
        jsonb_build_object('total_amount', NEW.total_amount, 'order_status', NEW.order_status),
        'order:' || NEW.id::text || ':created'
      );
    END IF;

    IF v_biz.owner_id IS NOT NULL AND v_biz.owner_id IS DISTINCT FROM NEW.customer_id THEN
      PERFORM public.enqueue_notification(
        v_biz.owner_id,
        'business_owner',
        'owner',
        'owner_new_order',
        'New Customer Order #' || v_short_id,
        'New order worth ₹' || round(COALESCE(NEW.total_amount, 0), 2)::text || ' received at ' || COALESCE(v_biz.name, 'your shop') || '.',
        '/business/orders',
        NEW.business_id,
        'order',
        NEW.id,
        jsonb_build_object('total_amount', NEW.total_amount),
        'owner:order:' || NEW.id::text || ':created'
      );
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.customer_id IS NOT NULL THEN
    IF OLD.order_status IS DISTINCT FROM NEW.order_status THEN
      IF NEW.order_status = 'confirmed' THEN
        v_event := 'order_accepted';
        v_title := 'Order #' || v_short_id || ' Accepted';
        v_body := COALESCE(v_biz.name, 'The shop') || ' accepted your order.';
      ELSIF NEW.order_status = 'preparing' THEN
        v_event := 'order_preparing';
        v_title := 'Preparing Order #' || v_short_id;
        v_body := COALESCE(v_biz.name, 'The shop') || ' has started preparing your items.';
      ELSIF NEW.order_status = 'ready' THEN
        v_event := 'order_ready';
        v_title := 'Order #' || v_short_id || ' Ready for Pickup!';
        v_body := 'Your order is ready for pickup at ' || COALESCE(v_biz.name, 'the shop') || '.';
      ELSIF NEW.order_status = 'completed' THEN
        v_event := 'order_completed';
        v_title := 'Order #' || v_short_id || ' Completed';
        v_body := 'Your order at ' || COALESCE(v_biz.name, 'the shop') || ' is complete. Digital Bill is ready in My History.';
      ELSIF NEW.order_status = 'cancelled' THEN
        v_event := 'order_cancelled';
        v_title := 'Order #' || v_short_id || ' Cancelled';
        v_body := 'Your order at ' || COALESCE(v_biz.name, 'the shop') || ' was cancelled.';
      END IF;

      IF v_event IS NOT NULL THEN
        PERFORM public.enqueue_notification(
          NEW.customer_id,
          'customer',
          'order',
          v_event,
          v_title,
          v_body,
          '/orders',
          NEW.business_id,
          'order',
          NEW.id,
          jsonb_build_object('order_status', NEW.order_status),
          'order:' || NEW.id::text || ':status:' || NEW.order_status::text
        );
      END IF;
    END IF;

    IF OLD.payment_status IS DISTINCT FROM NEW.payment_status THEN
      PERFORM public.enqueue_notification(
        NEW.customer_id,
        'customer',
        'order',
        'payment_status_changed',
        'Payment ' || initcap(NEW.payment_status::text) || ' (Order #' || v_short_id || ')',
        'Payment status for your order at ' || COALESCE(v_biz.name, 'SmartQ Shop') || ' is now ' || NEW.payment_status::text || '.',
        '/orders',
        NEW.business_id,
        'order',
        NEW.id,
        jsonb_build_object('payment_status', NEW.payment_status),
        'order:' || NEW.id::text || ':payment:' || NEW.payment_status::text
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_order_change ON public.orders;
CREATE TRIGGER trg_notify_on_order_change
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_order_change();

-- Business queue pause/resume notification trigger (alerts waiting customers & assigned staff)
CREATE OR REPLACE FUNCTION public.notify_on_business_queue_state_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_bucket text := to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI');
  v_waiter record;
  v_staff record;
BEGIN
  IF OLD.queue_paused IS NOT DISTINCT FROM NEW.queue_paused THEN
    RETURN NEW;
  END IF;

  -- Notify active waiting customers at this business today
  FOR v_waiter IN
    SELECT DISTINCT qt.customer_id, qt.id AS token_id, qt.display_token
    FROM public.queue_tokens qt
    WHERE qt.business_id = NEW.id
      AND qt.customer_id IS NOT NULL
      AND qt.status = 'waiting'
      AND (qt.queue_date = v_today OR (qt.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today)
  LOOP
    PERFORM public.enqueue_notification(
      v_waiter.customer_id,
      'customer',
      'eta',
      CASE WHEN NEW.queue_paused THEN 'queue_delayed' ELSE 'eta_changed' END,
      CASE
        WHEN NEW.queue_paused THEN 'Queue Paused at ' || COALESCE(NEW.name, 'Business')
        ELSE 'Queue Resumed at ' || COALESCE(NEW.name, 'Business')
      END,
      CASE
        WHEN NEW.queue_paused THEN
          'The operator temporarily paused the queue. Your token ' || COALESCE(v_waiter.display_token, '') || ' spot is preserved.'
        ELSE
          'The queue has resumed! Check My Tokens for your updated estimated wait time.'
      END,
      '/tokens',
      NEW.id,
      'queue_token',
      v_waiter.token_id,
      jsonb_build_object('queue_paused', NEW.queue_paused),
      'biz:' || NEW.id::text || ':pause:' || NEW.queue_paused::text || ':' || v_waiter.token_id::text || ':' || v_bucket
    );
  END LOOP;

  -- Notify assigned staff operators for this business
  FOR v_staff IN
    SELECT DISTINCT c.operator_id
    FROM public.counters c
    WHERE c.business_id = NEW.id
      AND c.operator_id IS NOT NULL
  LOOP
    PERFORM public.enqueue_notification(
      v_staff.operator_id,
      'staff',
      'staff',
      CASE WHEN NEW.queue_paused THEN 'staff_queue_paused' ELSE 'staff_queue_resumed' END,
      CASE
        WHEN NEW.queue_paused THEN 'Queue Paused — ' || COALESCE(NEW.name, 'Assigned Business')
        ELSE 'Queue Resumed — ' || COALESCE(NEW.name, 'Assigned Business')
      END,
      CASE
        WHEN NEW.queue_paused THEN 'New customer check-ins are paused for your assigned business.'
        ELSE 'Queue check-ins have resumed for your assigned business.'
      END,
      '/staff',
      NEW.id,
      'business',
      NEW.id,
      jsonb_build_object('queue_paused', NEW.queue_paused),
      'staff:biz:' || NEW.id::text || ':pause:' || NEW.queue_paused::text || ':' || v_staff.operator_id::text || ':' || v_bucket
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_business_queue_state_change ON public.businesses;
CREATE TRIGGER trg_notify_on_business_queue_state_change
  AFTER UPDATE ON public.businesses
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_business_queue_state_change();

-- Counter assignment & status change notifications for Staff
CREATE OR REPLACE FUNCTION public.notify_on_counter_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_biz_name text;
  v_bucket text := to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI');
BEGIN
  SELECT name INTO v_biz_name
  FROM public.businesses
  WHERE id = NEW.business_id;

  IF NEW.operator_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.operator_id IS DISTINCT FROM NEW.operator_id) THEN
    PERFORM public.enqueue_notification(
      NEW.operator_id,
      'staff',
      'staff',
      'staff_counter_assigned',
      'Assigned to ' || COALESCE(NEW.name, 'Service Counter'),
      'You have been assigned to operate ' || COALESCE(NEW.name, 'a counter') || ' at ' || COALESCE(v_biz_name, 'SmartQ Business') || '.',
      '/staff',
      NEW.business_id,
      'counter',
      NEW.id,
      jsonb_build_object('counter_id', NEW.id, 'is_active', NEW.is_active),
      'staff:counter:' || NEW.id::text || ':assigned:' || NEW.operator_id::text || ':' || v_bucket
    );
  ELSIF TG_OP = 'UPDATE'
     AND NEW.operator_id IS NOT NULL
     AND (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM public.enqueue_notification(
      NEW.operator_id,
      'staff',
      'staff',
      'staff_counter_updated',
      'Counter Status Updated: ' || COALESCE(NEW.name, 'Service Counter'),
      'Your assigned counter at ' || COALESCE(v_biz_name, 'SmartQ Business') || ' is now ' ||
        CASE WHEN COALESCE(NEW.is_active, true) THEN COALESCE(NEW.status, 'active') ELSE 'inactive' END || '.',
      '/staff',
      NEW.business_id,
      'counter',
      NEW.id,
      jsonb_build_object('counter_id', NEW.id, 'is_active', NEW.is_active, 'status', NEW.status),
      'staff:counter:' || NEW.id::text || ':state:' || COALESCE(NEW.is_active::text, 'true') || ':' || COALESCE(NEW.status, 'open') || ':' || v_bucket
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_counter_change ON public.counters;
CREATE TRIGGER trg_notify_on_counter_change
  AFTER INSERT OR UPDATE ON public.counters
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_counter_change();

-- ----------------------------------------------------------------------------
-- 5. HARDENED CLIENT-CALLABLE RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.notifications
  SET is_read = true, read_at = COALESCE(read_at, now())
  WHERE id = p_notification_id
    AND user_id = v_uid;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notification_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.notifications
  SET is_read = true, read_at = COALESCE(read_at, now())
  WHERE user_id = v_uid
    AND is_read = false;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_all_notifications_read() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;

-- Turn-approaching & significant ETA delay alerts (strictly verifies token ownership)
CREATE OR REPLACE FUNCTION public.report_customer_eta_alert(
  p_token_id uuid,
  p_alert_kind text,
  p_customers_ahead integer DEFAULT 0,
  p_eta_minutes integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token record;
  v_biz_name text;
  v_title text;
  v_body text;
  v_dedupe text;
  v_15m_bucket text := to_char(to_timestamp(floor(extract(epoch FROM now()) / 900) * 900), 'YYYYMMDDHH24MI');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_alert_kind NOT IN ('turn_approaching', 'significant_delay', 'eta_changed') THEN
    RAISE EXCEPTION 'Unsupported ETA alert kind.';
  END IF;

  SELECT id, business_id, customer_id, display_token, token_number, status
  INTO v_token
  FROM public.queue_tokens
  WHERE id = p_token_id
    AND customer_id = v_uid
    AND status = 'waiting';

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT name INTO v_biz_name
  FROM public.businesses
  WHERE id = v_token.business_id;

  IF p_alert_kind = 'turn_approaching' THEN
    v_title := 'Your Turn Is Approaching (' || COALESCE(v_token.display_token, '#' || v_token.token_number::text) || ')';
    v_body := CASE
      WHEN COALESCE(p_customers_ahead, 0) <= 0 THEN
        'You are next in line at ' || COALESCE(v_biz_name, 'the business') || '! Please stay near the counter.'
      ELSE
        'Only ' || p_customers_ahead::text || ' customer ahead at ' || COALESCE(v_biz_name, 'the business') ||
        CASE WHEN p_eta_minutes IS NOT NULL THEN ' (~' || GREATEST(0, p_eta_minutes)::text || ' min est.).' ELSE '.' END
    END;
    v_dedupe := 'token:' || v_token.id::text || ':turn_approaching';
  ELSIF p_alert_kind = 'significant_delay' THEN
    v_title := 'Queue Delay Update (' || COALESCE(v_token.display_token, '#' || v_token.token_number::text) || ')';
    v_body := 'Estimated wait at ' || COALESCE(v_biz_name, 'the business') || ' increased' ||
      CASE WHEN p_eta_minutes IS NOT NULL THEN ' to ~' || GREATEST(1, p_eta_minutes)::text || ' min (estimate).' ELSE ' due to longer service times.' END;
    v_dedupe := 'token:' || v_token.id::text || ':delay:' || v_15m_bucket;
  ELSE
    v_title := 'Updated Wait Estimate (' || COALESCE(v_token.display_token, '#' || v_token.token_number::text) || ')';
    v_body := 'Your estimated wait at ' || COALESCE(v_biz_name, 'the business') || ' updated' ||
      CASE WHEN p_eta_minutes IS NOT NULL THEN ' to ~' || GREATEST(0, p_eta_minutes)::text || ' min (estimate).' ELSE '.' END;
    v_dedupe := 'token:' || v_token.id::text || ':eta:' || v_15m_bucket;
  END IF;

  RETURN public.enqueue_notification(
    v_uid,
    'customer',
    'eta',
    p_alert_kind,
    v_title,
    v_body,
    '/tokens',
    v_token.business_id,
    'queue_token',
    v_token.id,
    jsonb_build_object('customers_ahead', p_customers_ahead, 'eta_minutes', p_eta_minutes),
    v_dedupe
  );
END;
$$;

REVOKE ALL ON FUNCTION public.report_customer_eta_alert(uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_customer_eta_alert(uuid, text, integer, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION (SAFELY ADD public.notifications)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERIES (Run separately after applying migration)
-- ============================================================================
-- 1. Verify tables & RLS enabled:
--    SELECT tablename, rowsecurity
--    FROM pg_tables
--    WHERE schemaname = 'public'
--      AND tablename IN ('notifications', 'notification_preferences', 'push_subscriptions');
--
-- 2. Verify policies on notification tables:
--    SELECT tablename, policyname, cmd, roles, qual, with_check
--    FROM pg_policies
--    WHERE schemaname = 'public'
--      AND tablename IN ('notifications', 'notification_preferences', 'push_subscriptions')
--    ORDER BY tablename, policyname;
--
-- 3. Verify SECURITY DEFINER functions & grants:
--    SELECT proname, pg_get_function_identity_arguments(oid) AS args, prosecdef
--    FROM pg_proc
--    WHERE pronamespace = 'public'::regnamespace
--      AND proname IN (
--        'enqueue_notification',
--        'mark_notification_read',
--        'mark_all_notifications_read',
--        'report_customer_eta_alert'
--      );
--
-- 4. Verify public.notifications is in supabase_realtime publication:
--    SELECT * FROM pg_publication_tables
--    WHERE pubname = 'supabase_realtime' AND tablename = 'notifications';
