'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';

function createBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url.replace(/\/$/, ''), key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'menutap-auth-v1',
    },
  });
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function statusLabel(status) {
  switch (status) {
    case 'active':
      return 'Active';
    case 'trialing':
      return 'Free trial';
    case 'past_due':
      return 'Past due';
    case 'paused':
      return 'Paused';
    case 'canceled':
      return 'Canceled';
    default:
      return 'No active plan';
  }
}

export default function AccountPageClient() {
  const [state, setState] = useState('loading'); // 'loading' | 'signed_out' | 'ready' | 'error'
  const [accessToken, setAccessToken] = useState('');
  const [billing, setBilling] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const sb = createBrowserSupabase();
      if (!sb) {
        if (!cancelled) {
          setState('error');
          setErrorMessage('Supabase browser configuration is missing.');
        }
        return;
      }

      const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
      if (cancelled) return;

      const session = sessionData?.session;
      if (sessionErr || !session?.access_token) {
        setState('signed_out');
        return;
      }

      setAccessToken(session.access_token);

      try {
        const res = await fetch('/api/billing/status', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: 'no-store',
        });
        const payload = await res.json();
        if (cancelled) return;

        if (res.status === 401) {
          setState('signed_out');
          return;
        }
        if (!res.ok) {
          throw new Error(payload?.error || 'Unable to load your billing details.');
        }

        setBilling(payload);
        setState('ready');
      } catch (err) {
        if (!cancelled) {
          setState('error');
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load account.');
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleOpenPortal() {
    if (!accessToken || portalLoading) return;
    setPortalLoading(true);
    setPortalError('');

    try {
      const res = await fetch('/api/billing/portal', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const payload = await res.json();
      if (!res.ok || !payload?.url) {
        throw new Error(payload?.error || 'Could not create a billing portal session.');
      }
      window.location.assign(payload.url);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Could not open customer portal.');
      setPortalLoading(false);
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
            <Link href="/#admin">Dashboard</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/account" aria-current="page" className="nav-active">
              Account &amp; Billing
            </Link>
          </nav>
          <div className="actions">
            <Link className="btn secondary small" href="/#admin">
              Back to workspace
            </Link>
          </div>
        </header>
      </div>

      <main className="container account-main">
        <div className="heading">
          <div>
            <h1>Account &amp; Billing</h1>
            <p>Manage your ZapMenu subscription, payment method, and downloadable invoices.</p>
          </div>
          <Link className="btn secondary small" href="/pricing">
            Compare plans
          </Link>
        </div>

        {state === 'loading' && (
          <section className="panel account-card">
            <p className="muted">Loading your subscription details…</p>
          </section>
        )}

        {state === 'signed_out' && (
          <section className="panel account-card">
            <h2>Sign in to manage your subscription</h2>
            <p>
              For your security, we verify your account before opening your Paddle customer billing
              portal.
            </p>
            <div className="actions" style={{ marginTop: 16 }}>
              <Link className="btn" href="/#login">
                Sign in to ZapMenu
              </Link>
              <Link className="btn secondary" href="/pricing">
                View plans
              </Link>
            </div>
          </section>
        )}

        {state === 'error' && (
          <section className="panel pricing-alert" role="alert">
            <strong>Unable to load account billing</strong>
            <p>{errorMessage}</p>
          </section>
        )}

        {state === 'ready' && billing && (
          <div className="account-grid">
            <section className="panel account-card">
              <div className="account-card-head">
                <div>
                  <span className="setup-kicker">Subscription</span>
                  <h2>{billing.access?.tier || 'Free'}</h2>
                </div>
                <span className={`status ${billing.access?.hasAccess ? '' : 'off'}`}>
                  {statusLabel(billing.access?.status)}
                </span>
              </div>

              <dl className="account-meta">
                <div>
                  <dt>Signed-in account</dt>
                  <dd>{billing.user?.email || '—'}</dd>
                </div>
                <div>
                  <dt>Paid access</dt>
                  <dd>{billing.access?.hasAccess ? 'Active' : 'Inactive'}</dd>
                </div>
                <div>
                  <dt>Current billing period ends</dt>
                  <dd>{formatDate(billing.access?.currentBillingPeriodEndsAt)}</dd>
                </div>
              </dl>

              {billing.access?.scheduledChangeAction && (
                <div className="menu-banner" style={{ marginTop: 14 }}>
                  Scheduled to <b>{billing.access.scheduledChangeAction}</b> on{' '}
                  <b>{formatDate(billing.access.scheduledChangeAt)}</b>.
                  {billing.access.hasAccess
                    ? ' Your paid access continues until that date.'
                    : ''}
                </div>
              )}

              {portalError && (
                <p className="auth-error" role="alert" style={{ marginTop: 12 }}>
                  {portalError}
                </p>
              )}

              <div className="actions" style={{ marginTop: 20 }}>
                {billing.customer ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={portalLoading}
                    onClick={handleOpenPortal}
                  >
                    {portalLoading ? 'Opening Paddle portal…' : 'Manage billing & invoices'}
                  </button>
                ) : (
                  <Link className="btn" href="/pricing">
                    Start 7-day free trial
                  </Link>
                )}
                <Link className="btn secondary" href="/pricing">
                  View all plans
                </Link>
              </div>
            </section>

            <section className="panel account-card">
              <h2>Self-service customer portal</h2>
              <p>
                ZapMenu uses Paddle&apos;s secure hosted billing portal so you can manage your
                subscription anytime without waiting on support:
              </p>
              <ul className="account-list">
                <li>Update your credit card or payment method</li>
                <li>Download PDF receipts and VAT/tax invoices</li>
                <li>Cancel or resume your subscription at the end of the billing period</li>
              </ul>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
