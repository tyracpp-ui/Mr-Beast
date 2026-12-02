import { isBookableBusinessRow } from '../lib/osmSafety';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import type {
  OrderLineItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductRecord,
  ServiceResult,
} from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const PRODUCT_COLUMNS = 'id, business_id, name, price, in_stock, created_at';
const ORDER_COLUMNS =
  'id, business_id, customer_id, items, total_amount, order_status, payment_method, payment_status, created_at';

const VALID_ORDER_STATUSES: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'completed',
  'cancelled',
];
const VALID_PAYMENT_STATUSES: readonly PaymentStatus[] = ['pending', 'paid', 'failed', 'refunded'];
const VALID_PAYMENT_METHODS: readonly PaymentMethod[] = ['pay_later', 'pay_now_sandbox'];

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function normalizeOrderStatus(value: unknown): OrderStatus {
  if (typeof value === 'string' && (VALID_ORDER_STATUSES as readonly string[]).includes(value)) {
    return value as OrderStatus;
  }
  return 'pending';
}

function normalizePaymentStatus(value: unknown): PaymentStatus {
  if (typeof value === 'string' && (VALID_PAYMENT_STATUSES as readonly string[]).includes(value)) {
    return value as PaymentStatus;
  }
  return 'pending';
}

function isRpcMissingError(error: { code?: string; message?: string }): boolean {
  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    message.includes('could not find the function') ||
    message.includes('does not exist')
  );
}

export function mapProductRow(raw: Record<string, unknown>): ProductRecord {
  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    name: toStringOrNull(raw.name) ?? 'Item',
    price: roundCurrency(Math.max(0, toNumber(raw.price, 0))),
    in_stock: typeof raw.in_stock === 'boolean' ? raw.in_stock : true,
    created_at: toStringOrNull(raw.created_at) ?? new Date().toISOString(),
  };
}

function mapLineItems(rawItems: unknown): OrderLineItem[] {
  let parsed: unknown = rawItems;
  if (typeof rawItems === 'string') {
    try {
      parsed = JSON.parse(rawItems);
    } catch {
      parsed = [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  return parsed
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((item) => {
      const quantity = Math.max(1, Math.round(toNumber(item.quantity ?? item.qty, 1)));
      const price = roundCurrency(Math.max(0, toNumber(item.price ?? item.unit_price, 0)));
      const lineTotal = roundCurrency(
        Math.max(0, toNumber(item.line_total ?? item.subtotal, price * quantity))
      );
      return {
        product_id: String(item.product_id ?? item.id ?? ''),
        name: toStringOrNull(item.name) ?? 'Item',
        price,
        quantity,
        line_total: lineTotal,
      };
    });
}

export function mapOrderRow(raw: Record<string, unknown>): OrderRecord {
  const items = mapLineItems(raw.items);
  const computedTotal = roundCurrency(items.reduce((sum, item) => sum + item.line_total, 0));
  const totalAmount = roundCurrency(Math.max(0, toNumber(raw.total_amount, computedTotal)));

  return {
    id: String(raw.id),
    business_id: String(raw.business_id),
    customer_id: String(raw.customer_id ?? ''),
    items,
    total_amount: totalAmount,
    order_status: normalizeOrderStatus(raw.order_status),
    payment_method: toStringOrNull(raw.payment_method) ?? 'pay_later',
    payment_status: normalizePaymentStatus(raw.payment_status),
    created_at: toStringOrNull(raw.created_at) ?? new Date().toISOString(),
  };
}

export interface ProductInput {
  name: string;
  price: number;
  in_stock: boolean;
}

export interface PlaceOrderItemInput {
  product_id: string;
  quantity: number;
}

export interface PlaceOrderParams {
  businessId: string;
  items: PlaceOrderItemInput[];
  paymentMethod: PaymentMethod;
}

export const orderService = {
  async getPublicProducts(businessId: string): Promise<ServiceResult<ProductRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('products')
      .select(PRODUCT_COLUMNS)
      .eq('business_id', businessId)
      .eq('in_stock', true)
      .order('name', { ascending: true })
      .limit(100);

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: ((data ?? []) as Record<string, unknown>[]).map(mapProductRow),
      error: null,
      connected: true,
    };
  },

  async getOwnerProducts(businessId: string): Promise<ServiceResult<ProductRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client
      .from('products')
      .select(PRODUCT_COLUMNS)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: ((data ?? []) as Record<string, unknown>[]).map(mapProductRow),
      error: null,
      connected: true,
    };
  },

  async createProduct(
    businessId: string,
    input: ProductInput
  ): Promise<ServiceResult<ProductRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: null, error: 'You must be signed in to add products.', connected: true };
    }

    const trimmedName = input.name.trim();
    if (!trimmedName) {
      return { data: null, error: 'Product name is required.', connected: true };
    }
    if (!Number.isFinite(input.price) || input.price < 0) {
      return { data: null, error: 'Please enter a valid non-negative price.', connected: true };
    }

    const payload = {
      business_id: businessId,
      name: trimmedName,
      price: roundCurrency(input.price),
      in_stock: Boolean(input.in_stock),
    };

    const { data, error } = await client
      .from('products')
      .insert(payload)
      .select(PRODUCT_COLUMNS)
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return { data: mapProductRow(data as Record<string, unknown>), error: null, connected: true };
  },

  async updateProduct(
    businessId: string,
    productId: string,
    input: Partial<ProductInput>
  ): Promise<ServiceResult<ProductRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: null, error: 'You must be signed in to update products.', connected: true };
    }

    const patch: Record<string, unknown> = {};
    if (typeof input.name === 'string') {
      const trimmedName = input.name.trim();
      if (!trimmedName) {
        return { data: null, error: 'Product name cannot be empty.', connected: true };
      }
      patch.name = trimmedName;
    }
    if (typeof input.price === 'number') {
      if (!Number.isFinite(input.price) || input.price < 0) {
        return { data: null, error: 'Please enter a valid non-negative price.', connected: true };
      }
      patch.price = roundCurrency(input.price);
    }
    if (typeof input.in_stock === 'boolean') {
      patch.in_stock = input.in_stock;
    }

    if (Object.keys(patch).length === 0) {
      return { data: null, error: 'No product fields provided to update.', connected: true };
    }

    const { data, error } = await client
      .from('products')
      .update(patch)
      .eq('id', productId)
      .eq('business_id', businessId)
      .select(PRODUCT_COLUMNS)
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return { data: mapProductRow(data as Record<string, unknown>), error: null, connected: true };
  },

  async deleteProduct(businessId: string, productId: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: null, error: 'You must be signed in to delete products.', connected: true };
    }

    const { error } = await client
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('business_id', businessId);

    return {
      data: null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  /**
   * Places a customer order in public.orders with order_status = 'pending' and payment_status = 'pending'.
   * Never trusts frontend prices or totals:
   *  1. Calls server-side PostgreSQL RPC `create_validated_order` when available so Postgres looks up
   *     authoritative prices and computes `total_amount` server-side.
   *  2. If the RPC is not yet installed, re-fetches live in-stock product rows from public.products
   *     for `businessId`, recalculates every line item and `total_amount` from database prices, and
   *     inserts with the authenticated session's `customer_id` (enforced further by RLS + DB trigger).
   */
  async placeOrder(params: PlaceOrderParams): Promise<ServiceResult<OrderRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: null, error: 'Please sign in to place an order.', connected: true };
    }

    if (!(VALID_PAYMENT_METHODS as readonly string[]).includes(params.paymentMethod)) {
      return { data: null, error: 'Invalid payment method selected.', connected: true };
    }

    // Aggregate & validate quantities per product_id
    const requestedQtyMap = new Map<string, number>();
    for (const entry of params.items) {
      const productId = typeof entry.product_id === 'string' ? entry.product_id.trim() : '';
      const qty = Math.floor(toNumber(entry.quantity, 0));
      if (!productId || !Number.isInteger(qty) || qty < 1 || qty > 99) {
        return {
          data: null,
          error: 'Each item must have a valid product and quantity between 1 and 99.',
          connected: true,
        };
      }
      const nextQty = (requestedQtyMap.get(productId) ?? 0) + qty;
      if (nextQty > 99) {
        return {
          data: null,
          error: 'Maximum quantity per item is 99.',
          connected: true,
        };
      }
      requestedQtyMap.set(productId, nextQty);
    }

    if (requestedQtyMap.size === 0) {
      return { data: null, error: 'Your cart is empty.', connected: true };
    }

    const normalizedRequestItems: PlaceOrderItemInput[] = Array.from(
      requestedQtyMap.entries()
    ).map(([product_id, quantity]) => ({ product_id, quantity }));

    // Primary path: Server-side RPC validates product ownership, stock, prices, and total_amount in Postgres
    const rpcRes = await client.rpc('create_validated_order', {
      p_business_id: params.businessId,
      p_items: normalizedRequestItems,
      p_payment_method: params.paymentMethod,
    });

    if (!rpcRes.error && rpcRes.data) {
      const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
      if (row && typeof row === 'object') {
        return {
          data: mapOrderRow(row as Record<string, unknown>),
          error: null,
          connected: true,
        };
      }
    }

    if (rpcRes.error && !isRpcMissingError(rpcRes.error)) {
      return {
        data: null,
        error: sanitizeSupabaseError(rpcRes.error.message),
        connected: true,
      };
    }

    // Fallback when create_validated_order RPC is not yet deployed:
    // Re-fetch authoritative business eligibility + product prices & stock directly from Postgres
    const { data: bizRow, error: bizError } = await client
      .from('businesses')
      .select('id, status, booking_enabled, queue_paused, is_active, data_source, verification_status')
      .eq('id', params.businessId)
      .maybeSingle();

    if (bizError) {
      return {
        data: null,
        error: sanitizeSupabaseError(bizError.message),
        connected: true,
      };
    }

    if (!bizRow || !isBookableBusinessRow(bizRow as Record<string, unknown>)) {
      return {
        data: null,
        error: 'This business is not verified or currently accepting SmartQ pickup orders.',
        connected: true,
      };
    }

    const productIds = Array.from(requestedQtyMap.keys());
    const { data: productRows, error: productsError } = await client
      .from('products')
      .select(PRODUCT_COLUMNS)
      .eq('business_id', params.businessId)
      .eq('in_stock', true)
      .in('id', productIds);

    if (productsError) {
      return {
        data: null,
        error: sanitizeSupabaseError(productsError.message),
        connected: true,
      };
    }

    const dbProducts = ((productRows ?? []) as Record<string, unknown>[]).map(mapProductRow);
    const dbProductMap = new Map<string, ProductRecord>();
    for (const product of dbProducts) {
      dbProductMap.set(product.id, product);
    }

    const validatedItems: OrderLineItem[] = [];
    for (const { product_id, quantity } of normalizedRequestItems) {
      const dbProduct = dbProductMap.get(product_id);
      if (!dbProduct || !dbProduct.in_stock) {
        return {
          data: null,
          error:
            'One or more items in your cart are no longer available or out of stock. Please refresh and try again.',
          connected: true,
        };
      }
      const lineTotal = roundCurrency(dbProduct.price * quantity);
      validatedItems.push({
        product_id: dbProduct.id,
        name: dbProduct.name,
        price: dbProduct.price,
        quantity,
        line_total: lineTotal,
      });
    }

    const validatedTotal = roundCurrency(
      validatedItems.reduce((sum, item) => sum + item.line_total, 0)
    );

    const { data, error } = await client
      .from('orders')
      .insert({
        business_id: params.businessId,
        customer_id: authData.user.id,
        items: validatedItems,
        total_amount: validatedTotal,
        order_status: 'pending',
        payment_method: params.paymentMethod,
        payment_status: 'pending',
      })
      .select(ORDER_COLUMNS)
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: mapOrderRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },

  async getCustomerOrders(): Promise<ServiceResult<OrderRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: [], error: 'Please sign in to view your orders.', connected: true };
    }

    const { data, error } = await client
      .from('orders')
      .select(ORDER_COLUMNS)
      .eq('customer_id', authData.user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    const mapped = ((data ?? []) as Record<string, unknown>[]).map(mapOrderRow);
    if (mapped.length === 0) {
      return { data: [], error: null, connected: true };
    }

    const businessIds = Array.from(new Set(mapped.map((o) => o.business_id)));
    const { data: bizRows } = await client
      .from('businesses')
      .select('*')
      .in('id', businessIds);

    const bizMap = new Map<
      string,
      { name: string; slug: string | null; address: string | null; phone: string | null }
    >();
    if (bizRows) {
      for (const row of bizRows as Record<string, unknown>[]) {
        const addressParts = [
          toStringOrNull(row.address),
          toStringOrNull(row.locality),
          toStringOrNull(row.city),
        ].filter(Boolean);
        bizMap.set(String(row.id), {
          name: toStringOrNull(row.name) ?? 'SmartQ Business',
          slug: toStringOrNull(row.slug),
          address: addressParts.length > 0 ? addressParts.join(', ') : null,
          phone: toStringOrNull(row.public_phone ?? row.phone ?? row.contact_phone),
        });
      }
    }

    const enriched = mapped.map((order) => {
      const biz = bizMap.get(order.business_id);
      return {
        ...order,
        business_name: biz?.name ?? order.business_name ?? 'SmartQ Business',
        business_slug: biz?.slug ?? order.business_slug ?? null,
        business_address: biz?.address ?? null,
        business_phone: biz?.phone ?? null,
      };
    });

    return { data: enriched, error: null, connected: true };
  },

  async getBusinessOrders(businessId: string): Promise<ServiceResult<OrderRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: [], error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: [], error: 'Please sign in to view business orders.', connected: true };
    }

    const { data, error } = await client
      .from('orders')
      .select(ORDER_COLUMNS)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return { data: [], error: sanitizeSupabaseError(error.message), connected: true };
    }

    const mapped = ((data ?? []) as Record<string, unknown>[]).map(mapOrderRow);
    return { data: mapped, error: null, connected: true };
  },

  async updateOrderStatus(
    businessId: string,
    orderId: string,
    updates: { order_status?: OrderStatus; payment_status?: PaymentStatus }
  ): Promise<ServiceResult<OrderRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      return { data: null, error: 'Please sign in to update order status.', connected: true };
    }

    const patch: Record<string, unknown> = {};
    if (updates.order_status !== undefined) {
      if (!(VALID_ORDER_STATUSES as readonly string[]).includes(updates.order_status)) {
        return { data: null, error: 'Invalid order status.', connected: true };
      }
      patch.order_status = updates.order_status;
    }
    if (updates.payment_status !== undefined) {
      if (!(VALID_PAYMENT_STATUSES as readonly string[]).includes(updates.payment_status)) {
        return { data: null, error: 'Invalid payment status.', connected: true };
      }
      patch.payment_status = updates.payment_status;
    }

    if (Object.keys(patch).length === 0) {
      return { data: null, error: 'No order updates provided.', connected: true };
    }

    const { data, error } = await client
      .from('orders')
      .update(patch)
      .eq('id', orderId)
      .eq('business_id', businessId)
      .select(ORDER_COLUMNS)
      .single();

    if (error) {
      return { data: null, error: sanitizeSupabaseError(error.message), connected: true };
    }

    return {
      data: mapOrderRow(data as Record<string, unknown>),
      error: null,
      connected: true,
    };
  },
};
