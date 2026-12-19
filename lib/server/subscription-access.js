/**
 * Subscription access and tier mapping helpers.
 *
 * Rules:
 * - Both `active` and `trialing` grant paid access.
 * - A `scheduled_change` (e.g. scheduled cancel or pause at period end) does NOT
 *   revoke access; access stays granted until `status` actually changes to `canceled`
 *   or `paused` (or `past_due` unless grace is explicitly enabled).
 */

const ACCESS_GRANTING_STATUSES = new Set(['active', 'trialing']);

/**
 * Decides whether a mirrored Paddle subscription record currently grants paid access.
 *
 * @param {null | undefined | {
 *   status?: string | null,
 *   scheduled_change_action?: string | null,
 *   scheduled_change_at?: string | null,
 * }} subscription
 * @param {{ allowPastDue?: boolean }} [options]
 * @returns {boolean}
 */
export function hasPaidAccess(subscription, options = {}) {
  if (!subscription || typeof subscription.status !== 'string') return false;
  const status = subscription.status.toLowerCase();

  if (ACCESS_GRANTING_STATUSES.has(status)) {
    return true;
  }

  if (status === 'past_due' && options.allowPastDue === true) {
    return true;
  }

  // `canceled`, `paused`, and default `past_due` do not grant access.
  return false;
}

/**
 * Maps a Paddle price ID back to the ZapMenu tier name and legacy DB plan key.
 */
export function mapPriceIdToPlan(priceId) {
  const id = typeof priceId === 'string' ? priceId.trim() : '';
  const starterIds = [
    process.env.NEXT_PUBLIC_PADDLE_STARTER_MONTHLY_PRICE_ID?.trim(),
    process.env.NEXT_PUBLIC_PADDLE_STARTER_ANNUAL_PRICE_ID?.trim(),
  ].filter(Boolean);
  const proIds = [
    process.env.NEXT_PUBLIC_PADDLE_PRO_MONTHLY_PRICE_ID?.trim(),
    process.env.NEXT_PUBLIC_PADDLE_PRO_ANNUAL_PRICE_ID?.trim(),
  ].filter(Boolean);
  const advancedIds = [
    process.env.NEXT_PUBLIC_PADDLE_ADVANCED_MONTHLY_PRICE_ID?.trim(),
    process.env.NEXT_PUBLIC_PADDLE_ADVANCED_ANNUAL_PRICE_ID?.trim(),
  ].filter(Boolean);

  if (id && advancedIds.includes(id)) {
    return { tier: 'Advanced', dbPlan: 'business' };
  }
  if (id && proIds.includes(id)) {
    return { tier: 'Pro', dbPlan: 'pro' };
  }
  if (id && starterIds.includes(id)) {
    return { tier: 'Starter', dbPlan: 'starter' };
  }
  return { tier: 'Unknown', dbPlan: 'starter' };
}

/**
 * Returns a normalized access summary for UI and authorization decisions.
 */
export function getAccessStatus(subscription, options = {}) {
  const hasAccess = hasPaidAccess(subscription, options);
  const status = subscription?.status || 'none';
  const mapped = mapPriceIdToPlan(subscription?.price_id);

  return {
    hasAccess,
    status,
    tier: subscription ? mapped.tier : 'Free',
    dbPlan: hasAccess ? mapped.dbPlan : 'starter',
    scheduledChangeAction: subscription?.scheduled_change_action || null,
    scheduledChangeAt: subscription?.scheduled_change_at || null,
    currentBillingPeriodEndsAt: subscription?.current_billing_period_ends_at || null,
  };
}
