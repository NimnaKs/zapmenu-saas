const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

(async () => {
  const root = process.cwd();
  const { detectCountryFromHeaders } = await import(pathToFileURL(path.join(root, 'lib/country.js')).href);
  const { getPaddleClientConfig } = await import(pathToFileURL(path.join(root, 'lib/paddle-config.js')).href);
  const { validatePricingTiers } = await import(pathToFileURL(path.join(root, 'lib/pricing-tiers.js')).href);

  // 1. Country header extraction
  const makeHeaders = (map) => ({ get: (k) => map[k.toLowerCase()] ?? null });
  assert.equal(detectCountryFromHeaders(makeHeaders({ 'x-vercel-ip-country': 'gb' })), 'GB');
  assert.equal(detectCountryFromHeaders(makeHeaders({ 'cf-ipcountry': 'au' })), 'AU');
  assert.equal(detectCountryFromHeaders(makeHeaders({ 'x-vercel-ip-country': 'XX' })), null);
  assert.equal(detectCountryFromHeaders(makeHeaders({ 'x-vercel-ip-country': 'OTHERS' })), null);
  assert.equal(detectCountryFromHeaders(makeHeaders({})), null);

  // 2. Paddle config fails loudly on unset or mismatched env/token
  const prevEnv = process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;
  const prevToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;

  delete process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;
  delete process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  assert.throws(() => getPaddleClientConfig(), /NEXT_PUBLIC_PADDLE_ENVIRONMENT/);

  process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT = 'sandbox';
  assert.throws(() => getPaddleClientConfig(), /NEXT_PUBLIC_PADDLE_CLIENT_TOKEN/);

  process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = 'live_wrong_prefix';
  assert.throws(() => getPaddleClientConfig(), /must start with "test_"/);

  process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = 'test_valid_sandbox_token';
  assert.deepEqual(getPaddleClientConfig(), {
    environment: 'sandbox',
    token: 'test_valid_sandbox_token',
  });

  if (prevEnv === undefined) delete process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;
  else process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT = prevEnv;
  if (prevToken === undefined) delete process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  else process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = prevToken;

  // 3. Pricing tiers validation
  assert.throws(
    () =>
      validatePricingTiers([
        { name: 'Starter', description: '', features: [], priceId: { month: 'pri_1', year: '' } },
      ]),
    /Starter annual price ID/
  );
  const validTiers = validatePricingTiers([
    { name: 'Starter', description: 'a', features: [], priceId: { month: 'pri_1', year: 'pri_2' } },
    { name: 'Pro', description: 'b', features: [], priceId: { month: 'pri_3', year: 'pri_4' } },
    { name: 'Advanced', description: 'c', features: [], priceId: { month: 'pri_5', year: 'pri_6' } },
  ]);
  assert.equal(validTiers.length, 3);

  // 4. Security & implementation guardrails
  const clientCode = fs.readFileSync(path.join(root, 'components/PricingPageClient.jsx'), 'utf8');
  assert.ok(!clientCode.includes('PADDLE_API_KEY'), 'Server API key must never appear in client code');
  assert.ok(!clientCode.includes('Intl.NumberFormat'), 'Client must display Paddle formattedTotals without reformatting');
  assert.ok(clientCode.includes("displayMode: 'overlay'"));
  assert.ok(clientCode.includes("variant: 'one-page'"));
  assert.ok(clientCode.includes('/welcome'));
  assert.ok(clientCode.includes('PricePreview'));

  assert.ok(fs.existsSync(path.join(root, 'app/pricing/page.jsx')));
  assert.ok(fs.existsSync(path.join(root, 'app/welcome/page.jsx')));

  console.log('PASS: Paddle pricing config fail-loudly checks, server country detection, tiers validation, and client guardrails');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
