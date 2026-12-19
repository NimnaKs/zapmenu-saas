import { NextResponse } from 'next/server';
import { getPaddleServerClient } from '../../../../lib/server/paddle.js';
import {
  getSupabaseAdminClient,
  verifySupabaseUserFromRequest,
} from '../../../../lib/server/supabase-admin.js';
import { resolveCustomerForAuthenticatedUser } from '../../../../lib/server/customer-billing.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  // 1. Verify authentication FIRST — never trust any customer ID from the client.
  const user = await verifySupabaseUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    // 2. Resolve the user's Paddle customer ID and subscription IDs strictly server-side.
    const db = getSupabaseAdminClient();
    const billing = await resolveCustomerForAuthenticatedUser(user, db);

    if (!billing.customer?.customer_id) {
      return NextResponse.json(
        {
          error:
            'No Paddle billing profile is linked to your account yet. Start a plan from the pricing page first.',
        },
        { status: 404 }
      );
    }

    const subscriptionIds = billing.subscriptions
      .map((s) => s.subscription_id)
      .filter(Boolean);

    // 3. Mint a Paddle-hosted Customer Portal session via the server-side Paddle SDK.
    const paddle = getPaddleServerClient();
    const session = await paddle.customerPortalSessions.create(
      billing.customer.customer_id,
      subscriptionIds
    );

    const portalUrl = session?.urls?.general?.overview;
    if (!portalUrl) {
      throw new Error('Paddle did not return a customer portal URL.');
    }

    return NextResponse.json({ url: portalUrl }, { status: 200 });
  } catch (err) {
    console.error('[billing-portal] Failed to create customer portal session:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to open billing portal.' },
      { status: 500 }
    );
  }
}
