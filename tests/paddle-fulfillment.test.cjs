const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function createInMemorySupabase() {
  const tables = {
    customers: new Map(),
    subscriptions: new Map(),
    paddle_transactions: new Map(),
    menutap_restaurants: new Map(),
    menutap_subscriptions: new Map(),
  };

  function makeQuery(tableName) {
    const store = tables[tableName];
    const filters = [];
    let orderCol = null;
    let orderAsc = true;
    let limitCount = null;

    const applyFilters = () => {
      let rows = Array.from(store.values());
      for (const f of filters) {
        if (f.type === 'eq') rows = rows.filter((r) => r[f.col] === f.val);
        else if (f.type === 'is') rows = rows.filter((r) => r[f.col] === f.val);
      }
      if (orderCol) {
        rows.sort((a, b) => {
          const av = String(a[orderCol] ?? '');
          const bv = String(b[orderCol] ?? '');
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitCount !== null) rows = rows.slice(0, limitCount);
      return rows;
    };

    const api = {
      select() {
        return api;
      },
      eq(col, val) {
        filters.push({ type: 'eq', col, val });
        return api;
      },
      is(col, val) {
        filters.push({ type: 'is', col, val });
        return api;
      },
      order(col, opts) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return api;
      },
      limit(n) {
        limitCount = n;
        return api;
      },
      async maybeSingle() {
        const rows = applyFilters();
        return { data: rows[0] ? { ...rows[0] } : null, error: null };
      },
      then(resolve, reject) {
        return Promise.resolve({ data: applyFilters().map((r) => ({ ...r })), error: null }).then(
          resolve,
          reject
        );
      },
      async upsert(record, opts) {
        const keyCol = opts?.onConflict;
        assert.ok(keyCol, `upsert on ${tableName} must specify onConflict`);
        const key = record[keyCol];
        const prev = store.get(key) || {};
        store.set(key, { ...prev, ...record });
        return { data: null, error: null };
      },
      update(patch) {
        const uFilters = [];
        const uApi = {
          eq(col, val) {
            uFilters.push({ type: 'eq', col, val });
            return uApi;
          },
          is(col, val) {
            uFilters.push({ type: 'is', col, val });
            return uApi;
          },
          then(resolve, reject) {
            for (const [k, row] of store.entries()) {
              const matches = uFilters.every((f) => row[f.col] === f.val);
              if (matches) store.set(k, { ...row, ...patch });
            }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject);
          },
        };
        return uApi;
      },
    };

    return api;
  }

  return {
    tables,
    from: (name) => makeQuery(name),
  };
}

function signPaddleBody(rawBody, secret, ts = Math.floor(Date.now() / 1000)) {
  const h1 = crypto.createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest('hex');
  return `ts=${ts};h1=${h1}`;
}

(async () => {
  const root = process.cwd();
  const { verifyPaddleWebhook } = await import(pathToFileURL(path.join(root, 'lib/server/paddle.js')).href);
  const { hasPaidAccess, getAccessStatus } = await import(
    pathToFileURL(path.join(root, 'lib/server/subscription-access.js')).href
  );
  const { processPaddleEvent } = await import(
    pathToFileURL(path.join(root, 'lib/server/paddle-webhook-handlers.js')).href
  );
  const { resolveCustomerForAuthenticatedUser } = await import(
    pathToFileURL(path.join(root, 'lib/server/customer-billing.js')).href
  );

  // 1. Access helper rules
  assert.equal(hasPaidAccess(null), false);
  assert.equal(hasPaidAccess({ status: 'active' }), true);
  assert.equal(hasPaidAccess({ status: 'trialing' }), true);
  assert.equal(
    hasPaidAccess({
      status: 'active',
      scheduled_change_action: 'cancel',
      scheduled_change_at: '2027-01-01T00:00:00Z',
    }),
    true,
    'Scheduled cancel must NOT revoke active access'
  );
  assert.equal(
    hasPaidAccess({
      status: 'trialing',
      scheduled_change_action: 'pause',
      scheduled_change_at: '2027-01-01T00:00:00Z',
    }),
    true,
    'Scheduled pause must NOT revoke trialing access'
  );
  assert.equal(hasPaidAccess({ status: 'canceled' }), false);
  assert.equal(hasPaidAccess({ status: 'paused' }), false);
  assert.equal(hasPaidAccess({ status: 'past_due' }), false);
  assert.equal(hasPaidAccess({ status: 'past_due' }, { allowPastDue: true }), true);

  // 2. Signature verification with real Paddle SDK unmarshal
  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const testSecret = 'pdl_ntfset_test_signing_secret_12345';
  process.env.PADDLE_ENVIRONMENT = 'sandbox';
  process.env.PADDLE_WEBHOOK_SECRET = testSecret;

  const sampleCustomerPayload = JSON.stringify({
    event_id: 'evt_01test_customer',
    event_type: 'customer.created',
    occurred_at: '2026-12-20T00:15:00.000Z',
    notification_id: 'ntf_01test',
    data: {
      id: 'ctm_01test123',
      name: 'Owner Name',
      email: 'Owner@Restaurant.com',
      marketing_consent: false,
      status: 'active',
      custom_data: { userId: '11111111-1111-4111-8111-111111111111' },
      locale: 'en',
      created_at: '2026-12-20T00:15:00.000Z',
      updated_at: '2026-12-20T00:15:00.000Z',
    },
  });

  const validSig = signPaddleBody(sampleCustomerPayload, testSecret);
  const unmarshaled = await verifyPaddleWebhook(sampleCustomerPayload, validSig);
  assert.equal(unmarshaled.eventType, 'customer.created');
  assert.equal(unmarshaled.data.id, 'ctm_01test123');

  // Tampered body MUST fail verification
  await assert.rejects(
    () => verifyPaddleWebhook(sampleCustomerPayload.replace('Owner@Restaurant.com', 'evil@example.com'), validSig),
    /.+/
  );
  // Wrong secret MUST fail verification
  const wrongSig = signPaddleBody(sampleCustomerPayload, 'pdl_ntfset_wrong_secret');
  await assert.rejects(() => verifyPaddleWebhook(sampleCustomerPayload, wrongSig), /.+/);

  if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
  else process.env.PADDLE_ENVIRONMENT = prevEnv;
  if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
  else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;

  // 3. Idempotent mirroring + out-of-order protection + entitlement sync
  process.env.NEXT_PUBLIC_PADDLE_PRO_MONTHLY_PRICE_ID = 'pri_01ma7q0434vjmsgkebnsp4gk2q';
  const db = createInMemorySupabase();
  const userId = '11111111-1111-4111-8111-111111111111';
  db.tables.menutap_restaurants.set('rest-1', {
    id: 'rest-1',
    owner_id: userId,
    branch_of: null,
  });

  const deps = {
    db,
    fetchCustomer: async () => ({ email: 'owner@restaurant.com', customData: { userId } }),
  };

  // Out-of-order: subscription.created arrives BEFORE customer.created
  const subCreatedEvent = {
    eventType: 'subscription.created',
    occurredAt: '2026-12-20T00:16:00.000Z',
    data: {
      id: 'sub_01test_pro',
      customerId: 'ctm_01test123',
      status: 'trialing',
      customData: { userId },
      scheduledChange: null,
      currentBillingPeriod: { endsAt: '2026-12-27T00:16:00.000Z' },
      items: [
        {
          status: 'trialing',
          price: { id: 'pri_01ma7q0434vjmsgkebnsp4gk2q', productId: 'pro_01ma7pz0jq6t29csw2arnevsjd' },
          product: { id: 'pro_01ma7pz0jq6t29csw2arnevsjd' },
        },
      ],
    },
  };

  const r1 = await processPaddleEvent(subCreatedEvent, deps);
  assert.equal(r1.handled, true);
  assert.equal(r1.hasPaidAccess, true);
  assert.equal(db.tables.customers.size, 1);
  assert.equal(db.tables.subscriptions.size, 1);
  assert.equal(db.tables.menutap_subscriptions.get('rest-1').plan, 'pro');

  // Duplicate delivery must remain idempotent (still 1 row)
  await processPaddleEvent(subCreatedEvent, deps);
  assert.equal(db.tables.subscriptions.size, 1);

  // Scheduled cancel keeps paid access active
  const subScheduledCancel = {
    ...subCreatedEvent,
    eventType: 'subscription.updated',
    occurredAt: '2026-12-21T00:00:00.000Z',
    data: {
      ...subCreatedEvent.data,
      status: 'active',
      scheduledChange: { action: 'cancel', effectiveAt: '2027-01-20T00:00:00.000Z' },
    },
  };
  const r2 = await processPaddleEvent(subScheduledCancel, deps);
  assert.equal(r2.hasPaidAccess, true);
  assert.equal(db.tables.subscriptions.get('sub_01test_pro').scheduled_change_action, 'cancel');
  assert.equal(db.tables.menutap_subscriptions.get('rest-1').plan, 'pro');

  // Out-of-order older event must NOT overwrite newer scheduled cancel state
  const rStale = await processPaddleEvent(subCreatedEvent, deps);
  assert.equal(rStale.stale, true);
  assert.equal(db.tables.subscriptions.get('sub_01test_pro').status, 'active');
  assert.equal(db.tables.subscriptions.get('sub_01test_pro').scheduled_change_action, 'cancel');

  // Actual cancellation revokes access and reverts restaurant plan to starter
  const subCanceled = {
    ...subCreatedEvent,
    eventType: 'subscription.canceled',
    occurredAt: '2027-01-20T00:00:05.000Z',
    data: {
      ...subCreatedEvent.data,
      status: 'canceled',
      scheduledChange: null,
    },
  };
  const r3 = await processPaddleEvent(subCanceled, deps);
  assert.equal(r3.hasPaidAccess, false);
  assert.equal(db.tables.subscriptions.get('sub_01test_pro').status, 'canceled');
  assert.equal(db.tables.menutap_subscriptions.get('rest-1').plan, 'starter');

  // Transaction completed is idempotent
  const txEvent = {
    eventType: 'transaction.completed',
    occurredAt: '2026-12-20T00:16:05.000Z',
    data: {
      id: 'txn_01test999',
      customerId: 'ctm_01test123',
      subscriptionId: 'sub_01test_pro',
      status: 'completed',
      currencyCode: 'USD',
      details: { totals: { total: '4000' } },
      billedAt: '2026-12-20T00:16:05.000Z',
    },
  };
  await processPaddleEvent(txEvent, deps);
  await processPaddleEvent(txEvent, deps);
  assert.equal(db.tables.paddle_transactions.size, 1);

  // Unknown event type is safely ignored
  const ignored = await processPaddleEvent({ eventType: 'adjustment.created', data: {} }, deps);
  assert.equal(ignored.ignored, true);

  // 4. Server-side customer resolution for authenticated user
  const resolved = await resolveCustomerForAuthenticatedUser(
    { id: userId, email: 'owner@restaurant.com', email_confirmed_at: '2026-12-01T00:00:00Z' },
    db
  );
  assert.equal(resolved.customer.customer_id, 'ctm_01test123');
  assert.equal(resolved.primarySubscription.subscription_id, 'sub_01test_pro');
  assert.equal(getAccessStatus(resolved.primarySubscription).hasAccess, false);

  // 5. Security check: server secrets must never appear in client components
  for (const file of ['components/PricingPageClient.jsx', 'components/AccountPageClient.jsx']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(!src.includes('PADDLE_API_KEY'), `${file} must not reference PADDLE_API_KEY`);
    assert.ok(!src.includes('PADDLE_WEBHOOK_SECRET'), `${file} must not reference PADDLE_WEBHOOK_SECRET`);
    assert.ok(!src.includes('SUPABASE_SERVICE_ROLE_KEY'), `${file} must not reference SUPABASE_SERVICE_ROLE_KEY`);
  }

  // Webhook route reads raw body via request.text()
  const webhookRoute = fs.readFileSync(path.join(root, 'app/api/webhooks/paddle/route.js'), 'utf8');
  assert.ok(webhookRoute.includes('await request.text()'));
  assert.ok(!webhookRoute.includes('request.json()'));

  console.log('PASS: Paddle webhook verification, idempotent mirroring, out-of-order safety, access helper, and portal security checks');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
