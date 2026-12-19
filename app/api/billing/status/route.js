import { NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  verifySupabaseUserFromRequest,
} from '../../../../lib/server/supabase-admin.js';
import { resolveCustomerForAuthenticatedUser } from '../../../../lib/server/customer-billing.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const user = await verifySupabaseUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const db = getSupabaseAdminClient();
    const billing = await resolveCustomerForAuthenticatedUser(user, db);

    return NextResponse.json(
      {
        user: { id: user.id, email: user.email || null },
        customer: billing.customer
          ? {
              customer_id: billing.customer.customer_id,
              email: billing.customer.email,
            }
          : null,
        subscription: billing.primarySubscription,
        access: billing.access,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('[billing-status] Failed to resolve billing state:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load billing status.' },
      { status: 500 }
    );
  }
}
