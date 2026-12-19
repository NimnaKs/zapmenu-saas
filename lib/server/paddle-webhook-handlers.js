/**
 * Idempotent Paddle webhook event handlers.
 *
 * Mirrors Paddle customers, subscriptions, and completed transactions into
 * Supabase (`public.customers`, `public.subscriptions`, `public.paddle_transactions`)
 * and synchronizes primary restaurant entitlements in `public.menutap_subscriptions`.
 */

import { EventName } from '@paddle/paddle-node-sdk';
import { getSupabaseAdminClient } from './supabase-admin.js';
import { getPaddleServerClient } from './paddle.js';
import { hasPaidAccess, mapPriceIdToPlan } from './subscription-access.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUBSCRIPTION_EVENTS = new Set([
  EventName.SubscriptionCreated,
  EventName.SubscriptionUpdated,
  EventName.SubscriptionCanceled,
  EventName.SubscriptionActivated,
  EventName.SubscriptionTrialing,
  EventName.SubscriptionPastDue,
  EventName.SubscriptionPaused,
  EventName.SubscriptionResumed,
]);

const CUSTOMER_EVENTS = new Set([
  EventName.CustomerCreated,
  EventName.CustomerUpdated,
]);

function extractUserId(customData) {
  if (!customData || typeof customData !== 'object') return null;
  const candidate = customData.userId ?? customData.user_id ?? null;
  if (typeof candidate === 'string' && UUID_RE.test(candidate.trim())) {
    return candidate.trim();
  }
  return null;
}

function isOlderEvent(existingOccurredAt, incomingOccurredAt) {
  if (!existingOccurredAt || !incomingOccurredAt) return false;
  const existingMs = Date.parse(existingOccurredAt);
  const incomingMs = Date.parse(incomingOccurredAt);
  if (!Number.isFinite(existingMs) || !Number.isFinite(incomingMs)) return false;
  return incomingMs < existingMs;
}

function extractPrimaryItem(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return { priceId: '', productId: '' };
  }
  const activeItem = items.find((i) => i?.status !== 'inactive') || items[0];
  const priceId = activeItem?.price?.id || '';
  const productId = activeItem?.product?.id || activeItem?.price?.productId || '';
  return { priceId, productId };
}

/**
 * Ensures a `public.customers` row exists before upserting a subscription or
 * transaction (protects against out-of-order deliveries where subscription.created
 * arrives before customer.created).
 */
async function ensureCustomerExists({ customerId, email, userId, occurredAt, db, fetchCustomer }) {
  if (!customerId) return null;

  const { data: existing, error: selectError } = await db
    .from('customers')
    .select('customer_id, email, user_id, last_event_occurred_at')
    .eq('customer_id', customerId)
    .maybeSingle();

  if (selectError) throw selectError;

  let resolvedEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : existing?.email || '';
  let resolvedUserId = userId || existing?.user_id || null;

  if (!resolvedEmail && typeof fetchCustomer === 'function') {
    try {
      const remote = await fetchCustomer(customerId);
      if (remote?.email) {
        resolvedEmail = remote.email.trim().toLowerCase();
      }
      if (!resolvedUserId && remote?.customData) {
        resolvedUserId = extractUserId(remote.customData);
      }
    } catch {
      // Fallback safely if Paddle lookup fails; customer.created/updated will backfill email.
    }
  }

  if (!resolvedEmail) {
    resolvedEmail = `${customerId.toLowerCase()}@pending.paddle.local`;
  }

  if (existing && isOlderEvent(existing.last_event_occurred_at, occurredAt)) {
    // Still backfill missing user_id even if the event timestamp is older.
    if (!existing.user_id && resolvedUserId) {
      const { error: patchError } = await db
        .from('customers')
        .update({ user_id: resolvedUserId, updated_at: new Date().toISOString() })
        .eq('customer_id', customerId);
      if (patchError) throw patchError;
      return { ...existing, user_id: resolvedUserId };
    }
    return existing;
  }

  const now = new Date().toISOString();
  const payload = {
    customer_id: customerId,
    email: resolvedEmail,
    user_id: resolvedUserId,
    last_event_occurred_at: occurredAt || existing?.last_event_occurred_at || now,
    updated_at: now,
  };

  const { error: upsertError } = await db
    .from('customers')
    .upsert(payload, { onConflict: 'customer_id' });

  if (upsertError) throw upsertError;
  return payload;
}

/**
 * Syncs ZapMenu's existing `public.menutap_subscriptions` entitlement table for
 * the user's primary restaurant (branch_of IS NULL) when a user_id is linked.
 */
async function syncRestaurantEntitlement(db, userId, subscriptionRecord) {
  if (!userId || !subscriptionRecord) return;

  const { data: primaryRest, error: restError } = await db
    .from('menutap_restaurants')
    .select('id')
    .eq('owner_id', userId)
    .is('branch_of', null)
    .maybeSingle();

  if (restError || !primaryRest?.id) return;

  const grantsAccess = hasPaidAccess(subscriptionRecord);
  const { dbPlan } = mapPriceIdToPlan(subscriptionRecord.price_id);
  const plan = grantsAccess ? dbPlan : 'starter';
  const expiresAt =
    plan === 'starter'
      ? null
      : subscriptionRecord.current_billing_period_ends_at || null;

  await db
    .from('menutap_subscriptions')
    .upsert(
      {
        restaurant_id: primaryRest.id,
        plan,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'restaurant_id' }
    );
}

export async function handleCustomerEvent(event, deps) {
  const c = event.data;
  const userId = extractUserId(c.customData);
  const customer = await ensureCustomerExists({
    customerId: c.id,
    email: c.email,
    userId,
    occurredAt: event.occurredAt,
    db: deps.db,
    fetchCustomer: deps.fetchCustomer,
  });

  return {
    handled: true,
    eventType: event.eventType,
    customerId: customer?.customer_id || c.id,
  };
}

export async function handleSubscriptionEvent(event, deps) {
  const s = event.data;
  const occurredAt = event.occurredAt || s.updatedAt || new Date().toISOString();
  const userId = extractUserId(s.customData);

  const customer = await ensureCustomerExists({
    customerId: s.customerId,
    email: null,
    userId,
    occurredAt,
    db: deps.db,
    fetchCustomer: deps.fetchCustomer,
  });

  const { data: existing, error: selectError } = await deps.db
    .from('subscriptions')
    .select('subscription_id, last_event_occurred_at')
    .eq('subscription_id', s.id)
    .maybeSingle();

  if (selectError) throw selectError;

  if (existing && isOlderEvent(existing.last_event_occurred_at, occurredAt)) {
    return {
      handled: true,
      stale: true,
      eventType: event.eventType,
      subscriptionId: s.id,
    };
  }

  const { priceId, productId } = extractPrimaryItem(s.items);
  const now = new Date().toISOString();

  const record = {
    subscription_id: s.id,
    customer_id: s.customerId,
    status: s.status,
    price_id: priceId,
    product_id: productId,
    scheduled_change_action: s.scheduledChange?.action || null,
    scheduled_change_at: s.scheduledChange?.effectiveAt || null,
    current_billing_period_ends_at: s.currentBillingPeriod?.endsAt || null,
    last_event_occurred_at: occurredAt,
    updated_at: now,
  };

  const { error: upsertError } = await deps.db
    .from('subscriptions')
    .upsert(record, { onConflict: 'subscription_id' });

  if (upsertError) throw upsertError;

  await syncRestaurantEntitlement(deps.db, customer?.user_id || userId, record);

  return {
    handled: true,
    eventType: event.eventType,
    subscriptionId: s.id,
    status: s.status,
    hasPaidAccess: hasPaidAccess(record),
  };
}

export async function handleTransactionCompleted(event, deps) {
  const tx = event.data;
  const occurredAt = event.occurredAt || tx.updatedAt || new Date().toISOString();
  const userId = extractUserId(tx.customData);

  if (tx.customerId) {
    await ensureCustomerExists({
      customerId: tx.customerId,
      email: null,
      userId,
      occurredAt,
      db: deps.db,
      fetchCustomer: deps.fetchCustomer,
    });
  }

  // Only reference subscription_id if that subscription row is already mirrored (avoids FK error on out-of-order tx).
  let linkedSubId = null;
  if (tx.subscriptionId) {
    const { data: subRow } = await deps.db
      .from('subscriptions')
      .select('subscription_id')
      .eq('subscription_id', tx.subscriptionId)
      .maybeSingle();
    if (subRow?.subscription_id) {
      linkedSubId = subRow.subscription_id;
    }
  }

  const now = new Date().toISOString();
  const record = {
    transaction_id: tx.id,
    customer_id: tx.customerId || null,
    subscription_id: linkedSubId,
    status: tx.status || 'completed',
    currency_code: tx.currencyCode || null,
    total: tx.details?.totals?.total || null,
    billed_at: tx.billedAt || occurredAt,
    updated_at: now,
  };

  const { error: upsertError } = await deps.db
    .from('paddle_transactions')
    .upsert(record, { onConflict: 'transaction_id' });

  if (upsertError) throw upsertError;

  return {
    handled: true,
    eventType: event.eventType,
    transactionId: tx.id,
  };
}

/**
 * Routes a verified Paddle webhook event to its typed idempotent handler.
 * Unrecognized event types are safely ignored.
 */
export async function processPaddleEvent(event, injectedDeps = null) {
  const deps = injectedDeps || {
    db: getSupabaseAdminClient(),
    fetchCustomer: async (customerId) => getPaddleServerClient().customers.get(customerId),
  };

  if (!event || !event.eventType) {
    return { handled: false, ignored: true, eventType: 'unknown' };
  }

  if (CUSTOMER_EVENTS.has(event.eventType)) {
    return handleCustomerEvent(event, deps);
  }

  if (SUBSCRIPTION_EVENTS.has(event.eventType)) {
    return handleSubscriptionEvent(event, deps);
  }

  if (event.eventType === EventName.TransactionCompleted) {
    return handleTransactionCompleted(event, deps);
  }

  return {
    handled: false,
    ignored: true,
    eventType: event.eventType,
  };
}
