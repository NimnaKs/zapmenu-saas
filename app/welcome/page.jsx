import Link from 'next/link';

export const metadata = {
  title: 'Welcome to ZapMenu',
  description: 'Your ZapMenu subscription checkout is complete. Start building your restaurant menu.',
};

export default function WelcomePage() {
  return (
    <div className="pricing-page">
      <div className="site-header">
        <header className="container topnav">
          <Link href="/" className="brand" aria-label="ZapMenu">
            <img className="brand-logo" src="/assets/zapmenu-logo.png" alt="ZapMenu" />
          </Link>
          <div className="actions">
            <Link className="btn small" href="/#admin">
              Open dashboard
            </Link>
          </div>
        </header>
      </div>

      <main className="container welcome-main">
        <section className="panel welcome-card">
          <div className="welcome-check" aria-hidden="true">
            ✓
          </div>
          <div className="eyebrow">Checkout complete</div>
          <h1>Welcome to ZapMenu!</h1>
          <p>
            Your 7-day free trial is now set up. You can head straight into your restaurant workspace
            to add dishes, customize your theme, and download print-ready table QR codes.
          </p>

          <div className="welcome-steps">
            <div>
              <b>1. Sign in or create your ZapMenu account</b>
              <small>
                Use the same email you entered at checkout so your subscription links to your
                restaurant automatically.
              </small>
            </div>
            <div>
              <b>2. Build or import your menu</b>
              <small>Add items manually or upload your Excel / CSV spreadsheet in seconds.</small>
            </div>
            <div>
              <b>3. Print your table QR codes</b>
              <small>Download crisp PNG, SVG, or multi-table A4 PDFs from QR Studio.</small>
            </div>
          </div>

          <div className="actions welcome-actions">
            <Link className="btn" href="/#admin">
              Go to restaurant dashboard
            </Link>
            <Link className="btn secondary" href="/#signup">
              Create account
            </Link>
            <Link className="btn secondary" href="/account">
              Account &amp; billing
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
