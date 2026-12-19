/**
 * Server-only helper that resolves an authenticated Supabase user's mirrored
 * Paddle customer and subscriptions. Never trusts any client-supplied customer ID.
 */

import { getAccessStatus, hasPaidAccess } from './subscription-access.js';

export async function resolveCustomerForAuthenticatedUser(authUser, db) {
  if (!authUser?.id) {
    return { customer: null, subscriptions: [], primarySubscription: null, access: getAccessStatus(null) };
  }

  let { data: customer, error: byUserErr } = await db
    .from('customers')
    .select('customer_id, email, user_id, created_at, updated_at')
    .eq('user_id', authUser.id)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (byUserErr) throw byUserErr;

  // Safe fallback: if the user signed up or checked out before user_id was linked,
  // match an unlinked customer record by their verified email and attach user_id.
  if (!customer && authUser.email && authUser.email_confirmed_at) {
    const normalizedEmail = authUser.email.trim().toLowerCase();
    const { data: byEmail, error: byEmailErr } = await db
      .from('customers')
      .select('customer_id, email, user_id, created_at, updated_at')
      .eq('email', normalizedEmail)
      .is('user_id', null)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (byEmailErr) throw byEmailErr;

    if (byEmail) {
      const { error: linkErr } = await db
        .from('customers')
        .update({ user_id: authUser.id, updated_at: new Date().toISOString() })
        .eq('customer_id', byEmail.customer_id)
        .is('user_id', null);
      if (linkErr) throw linkErr;
      customer = { ...byEmail, user_id: authUser.id };
    }
  }

  if (!customer) {
    return { customer: null, subscriptions: [], primarySubscription: null, access: getAccessStatus(null) };
  }

  const { data: subscriptions, error: subErr } = await db
    .from('subscriptions')
    .select(
      'subscription_id, customer_id, status, price_id, product_id, scheduled_change_action, scheduled_change_at, current_billing_period_ends_at, created_at, updated_at'
    )
    .eq('customer_id', customer.customer_id)
    .order('updated_at', { ascending: false });

  if (subErr) throw subErr;

  const list = subscriptions || [];
  const primarySubscription = list.find((s) => hasPaidAccess(s)) || list[0] || null;
  const access = getAccessStatus(primarySubscription);

  return {
    customer,
    subscriptions: list,
    primarySubscription,
    access,
  };
}
