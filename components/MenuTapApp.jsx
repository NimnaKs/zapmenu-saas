'use client';

import { useEffect } from 'react';

// The V6.0 runtime uses classic browser scripts with shared global bindings and
// hash routing. They are deliberately loaded in order after React mounts the
// shell, preserving existing customer QR URLs and all restaurant functionality.
const runtime = [
  'qr.js',
  'supabase.js',
  'app.js',
  'smart.js',
  'engagement.js',
  'global.js',
  'billing.js',
  'ops.js',
  'xlsx-reader.js',
  'import.js',
  'qr-studio.js',
  'onboarding.js',
  'business.js',
  'live.js',
];

function loadScript(file) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/menutap/' + file;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load ' + file));
    };
    document.head.appendChild(script);
  });
}

function boot() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local, then restart the app.');
  }
  // Only the public/publishable key belongs in the browser. Never use a
  // database password, secret key or service-role key here.
  window.MENUTAP_CONFIG = { url: url.replace(/\/$/, ''), key };
  return runtime.reduce((chain, file) => chain.then(() => loadScript(file)), Promise.resolve());
}

export default function MenuTapApp() {
  useEffect(() => {
    const root = document.getElementById('app');
    // React development Strict Mode may run effects more than once.
    // The classic runtime must only be evaluated once per page.
    if (window.__menuTapRuntimeRoot && window.__menuTapRuntimeRoot !== root) {
      window.location.reload();
      return;
    }
    window.__menuTapRuntimeRoot = root;
    if (!window.__menuTapRuntimePromise) {
      window.__menuTapRuntimePromise = Promise.resolve().then(boot);
    }
    window.__menuTapRuntimePromise.catch((error) => {
      if (!root.isConnected) return;
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = error.message || 'Unable to open MenuTap. Refresh the page to try again.';
      const panel = document.createElement('main');
      panel.className = 'container';
      panel.style.padding = '40px 0';
      const h1 = document.createElement('h1');
      h1.textContent = 'Unable to open MenuTap';
      panel.append(h1, message);
      root.replaceChildren(panel);
    });
  }, []);

  return (
    <>
      {/* These are intentionally unmanaged DOM roots for the existing runtime. */}
      <div id="app" />
      <div id="toast" role="status" />
      <dialog id="modal" />
      <noscript>MenuTap needs JavaScript to display your menu and dashboard.</noscript>
    </>
  );
}
