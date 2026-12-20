'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { initializePaddle } from '@paddle/paddle-js';
import { createClient } from '@supabase/supabase-js';
import { getPaddleClientConfig } from '../lib/paddle-config';
import { PRICING_TIERS, validatePricingTiers } from '../lib/pricing-tiers';

function getSignedInUser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Promise.resolve(null);

  const sb = createClient(url.replace(/\/$/, ''), key, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'menutap-auth-v1',
    },
  });

  return sb.auth
    .getSession()
    .then(({ data }) => {
      const user = data?.session?.user;
      if (!user) return null;
      return { id: user.id, email: user.email || null };
    })
    .catch(() => null);
}

export default function PricingPageClient({ detectedCountry = null }) {
  const router = useRouter();
  const paddleRef = useRef(null);

  const [interval, setInterval] = useState('month');
  const [priceMap, setPriceMap] = useState({});
  const [regionInfo, setRegionInfo] = useState({ currencyCode: '', countryCode: detectedCountry || '' });
  const [signedInUser, setSignedInUser] = useState(null);
  const customerEmail = signedInUser?.email || null;
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [openingPriceId, setOpeningPriceId] = useState('');

  useEffect(() => {
    let cancelled = false;

    getSignedInUser().then((user) => {
      if (!cancelled && user) setSignedInUser(user);
    });

    async function initAndPreview() {
      let config;
      let tiers;
      try {
        config = getPaddleClientConfig();
        tiers = validatePricingTiers(PRICING_TIERS);
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(err instanceof Error ? err.message : 'Paddle configuration error.');
        }
        return;
      }

      try {
        const paddle = await initializePaddle({
          environment: config.environment,
          token: config.token,
          eventCallback: (event) => {
            if (event?.name === 'checkout.completed') {
              router.push('/welcome');
            }
          },
        });

        if (!paddle) {
          throw new Error('Paddle.js failed to initialize. Check your client-side token and network connection.');
        }

        if (cancelled) return;
        paddleRef.current = paddle;

        // Only pass address.countryCode when a valid 2-letter ISO code was
        // detected server-side; otherwise omit address so Paddle auto-detects by IP.
        const addressParam =
          typeof detectedCountry === 'string' && /^[A-Z]{2}$/.test(detectedCountry)
            ? { address: { countryCode: detectedCountry } }
            : {};

        const monthItems = tiers.map((t) => ({ priceId: t.priceId.month, quantity: 1 }));
        const yearItems = tiers.map((t) => ({ priceId: t.priceId.year, quantity: 1 }));

        const [monthPreview, yearPreview] = await Promise.all([
          paddle.PricePreview({ items: monthItems, ...addressParam }),
          paddle.PricePreview({ items: yearItems, ...addressParam }),
        ]);

        if (cancelled) return;

        const nextPrices = {};
        for (const preview of [monthPreview, yearPreview]) {
          const lineItems = preview?.data?.details?.lineItems || [];
          for (const item of lineItems) {
            if (item?.price?.id && item?.formattedTotals) {
              nextPrices[item.price.id] = {
                formattedTotals: item.formattedTotals,
                taxMode: item.price.taxMode,
                hasTax: item.totals?.tax && item.totals.tax !== '0',
                trialPeriod: item.price.trialPeriod || null,
              };
            }
          }
        }

        const resolvedCurrency = monthPreview?.data?.currencyCode || yearPreview?.data?.currencyCode || '';
        const resolvedCountry =
          monthPreview?.data?.address?.countryCode ||
          yearPreview?.data?.address?.countryCode ||
          detectedCountry ||
          '';

        setPriceMap(nextPrices);
        setRegionInfo({ currencyCode: resolvedCurrency, countryCode: resolvedCountry });
        setStatus('ready');
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Unable to load localized prices from Paddle. Please try again.'
          );
        }
      }
    }

    initAndPreview();

    return () => {
      cancelled = true;
    };
  }, [detectedCountry, router]);

  function handleSubscribe(tier) {
    const paddle = paddleRef.current;
    const priceId = tier.priceId[interval];

    if (!paddle || !priceId) return;

    setOpeningPriceId(priceId);
    try {
      paddle.Checkout.open({
        items: [{ priceId, quantity: 1 }],
        ...(customerEmail ? { customer: { email: customerEmail } } : {}),
        ...(signedInUser?.id ? { customData: { userId: signedInUser.id } } : {}),
        settings: {
          displayMode: 'overlay',
          variant: 'one-page',
          theme: 'light',
          successUrl: `${window.location.origin}/welcome`,
        },
      });
    } finally {
      setTimeout(() => setOpeningPriceId(''), 600);
    }
  }

  return (
    <div className="pricing-page">
      <div className="site-header">
        <header className="container topnav">
          <Link href="/" className="brand" aria-label="ZapMenu">
            <img className="brand-logo" src="/assets/zapmenu-logo.png" alt="ZapMenu" />
          </Link>
          <nav className="navlinks">
            <Link href="/#features">Features</Link>
            <Link href="/#templates">Templates</Link>
            <Link href="/pricing" aria-current="page" className="nav-active">
              Pricing
            </Link>
            <Link href="/#menu">Live demo</Link>
          </nav>
          <div className="actions">
            {customerEmail ? (
              <Link className="btn ghost small" href="/account">
                Account &amp; billing
              </Link>
            ) : (
              <Link className="btn ghost small" href="/#login">
                Sign in
              </Link>
            )}
            <Link className="btn small" href="/#admin">
              Dashboard
            </Link>
          </div>
        </header>
      </div>

      <main className="container pricing-main">
        <section className="pricing-hero">
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            7-day free trial on every plan
          </div>
          <h1>Simple, transparent pricing for every restaurant.</h1>
          <p>
            Start with a 7-day free trial. Switch plans or cancel anytime—prices are automatically
            localized for your region.
          </p>

          <div className="billing-toggle-wrap">
            <div className="billing-toggle" role="group" aria-label="Billing interval">
              <button
                type="button"
                className={interval === 'month' ? 'active' : ''}
                aria-pressed={interval === 'month'}
                onClick={() => setInterval('month')}
              >
                Monthly
              </button>
              <button
                type="button"
                className={interval === 'year' ? 'active' : ''}
                aria-pressed={interval === 'year'}
                onClick={() => setInterval('year')}
              >
                Yearly
                <span className="toggle-save">2 months free</span>
              </button>
            </div>

            {status === 'ready' && regionInfo.currencyCode && (
              <div className="region-pill">
                Localized pricing · {regionInfo.currencyCode}
                {regionInfo.countryCode ? ` (${regionInfo.countryCode})` : ''}
              </div>
            )}
          </div>
        </section>

        {status === 'error' && (
          <div className="panel pricing-alert" role="alert">
            <div>
              <strong>Paddle checkout is not ready</strong>
              <p>{errorMessage}</p>
            </div>
          </div>
        )}

        <section className="cards pricing-grid pricing-tiers-grid" aria-label="Subscription plans">
          {PRICING_TIERS.map((tier) => {
            const activePriceId = tier.priceId[interval];
            const preview = priceMap[activePriceId];
            const totalDisplay = preview?.formattedTotals?.total;
            const taxDisplay = preview?.hasTax ? preview.formattedTotals.tax : null;
            const isOpening = openingPriceId === activePriceId;

            return (
              <article
                key={tier.name}
                className={`price-card ${tier.featured ? 'featured' : ''}`}
              >
                <div className="price-head">
                  <h3>{tier.name}</h3>
                  {tier.badge && <span className="badge-lime">{tier.badge}</span>}
                </div>
                <p>{tier.description}</p>

                <div className="price-amount-block">
                  {status === 'loading' ? (
                    <div className="price-skeleton" aria-label="Loading localized price" />
                  ) : totalDisplay ? (
                    <>
                      <div className="amount">
                        {totalDisplay}
                        <small>{interval === 'month' ? ' / month' : ' / year'}</small>
                      </div>
                      <div className="price-submeta">
                        <span>7-day free trial</span>
                        {taxDisplay && <span> · includes {taxDisplay} tax</span>}
                      </div>
                    </>
                  ) : (
                    <div className="price-unavailable">Price unavailable</div>
                  )}
                </div>

                <ul>
                  {tier.features.map((feat) => (
                    <li key={feat}>{feat}</li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={`btn ${tier.featured ? 'light' : 'secondary'}`}
                  disabled={status !== 'ready' || !totalDisplay || isOpening}
                  onClick={() => handleSubscribe(tier)}
                >
                  {isOpening ? 'Opening checkout…' : `Subscribe to ${tier.name}`}
                </button>
              </article>
            );
          })}
        </section>

        <section className="pricing-footnote">
          <p>
            {customerEmail ? (
              <>
                Signed in as <strong>{customerEmail}</strong> — your email will be prefilled at
                checkout and linked to your restaurant automatically.
              </>
            ) : (
              <>
                Already have a ZapMenu account?{' '}
                <Link href="/#login" style={{ color: 'var(--brand)', fontWeight: 600, textDecoration: 'underline' }}>
                  Sign in first
                </Link>{' '}
                to prefill your email and link your restaurant automatically—or subscribe right away
                and create your account after checkout.
              </>
            )}
          </p>
          <p className="hint">
            Prices shown are exact totals returned by Paddle for your location. Payment details are
            collected at trial signup; you will not be charged until your 7-day free trial ends.
          </p>
        </section>

        <section className="pricing-faq" aria-label="Frequently asked questions">
          <div className="panel">
            <h3>How does the 7-day free trial work?</h3>
            <p>
              Every plan includes a full 7-day free trial. You can explore themes, languages, QR
              Studio, and analytics risk-free and cancel from your billing portal before the trial
              ends.
            </p>
          </div>
          <div className="panel">
            <h3>Can I switch plans or cancel anytime?</h3>
            <p>
              Yes. Use the self-service Account &amp; Billing portal anytime to update your card,
              download invoices, or cancel at the end of your current billing period—your access
              continues until the period ends.
            </p>
          </div>
          <div className="panel">
            <h3>Do my table QR codes change if I update my menu?</h3>
            <p>
              Never. Your QR links are permanent. Update prices, dishes, or mark items sold out in
              seconds without reprinting a single card.
            </p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer">
          <Link href="/" className="brand" aria-label="ZapMenu">
            <img className="brand-logo" src="/assets/zapmenu-logo.png" alt="ZapMenu" />
          </Link>
          <small>© 2026 ZapMenu · Digital menus for restaurants worldwide</small>
          <div className="footer-links">
            <Link href="/#features">Features</Link>
            <Link href="/#templates">Templates</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/#menu">Live demo</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
