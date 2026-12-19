# MenuTap V4 launch runbook

## Current state
- Public Site: https://menutap-lk.rumex-ott-3703.chatgpt.site
- Supabase project: cxtnsnenrpeyqgbupysu
- Manual plan requests, administrator review, entitlement enforcement and receipt logging are active. No card collection, automatic billing, or merchant provider is connected.
- Email verification remains enabled. Production signup and reset delivery require custom SMTP and tested redirect allowlists.
- Audit history starts with V4; it is an operations trail, not an external uptime monitor or immutable offsite archive.

## Transactional email
1. Open Supabase project Authentication settings. Under URL Configuration set Site URL to the public Site URL and allow the exact same URL ending in "/". Keep permitted redirects narrow; add a future domain only after it is verified.
2. Select a transactional SMTP provider, verify the sender domain and configure its SPF/DKIM records as directed by that provider. Enter SMTP credentials in the Supabase Authentication email/SMTP dashboard, never in browser JS, source control, or support messages.
3. Enable custom SMTP and set appropriate signup/reset rate limits. Keep email confirmation enabled. Verify sender name/address and email templates.
4. From an unrelated email address create a real test account, confirm its email, create a draft restaurant, sign out and test password reset. Check expired and reused links and mail delivery logs. Enable leaked-password protection if supported by the Supabase plan. Do not launch until these checks are successful.

## Merchant integration (future)
Create a merchant account appropriate to the business's jurisdiction and complete verification. Use hosted checkout with products/prices matching current USD plans. Provider secrets and webhook verification must remain in a server-only environment. Map provider subscription and checkout IDs to server-issued restaurant IDs; trust verified webhook events, not browser redirects or user-provided payment claims. Store unique provider event IDs to ensure idempotency; handle retries, subscription changes, cancellations, refunds, expiry, currency/tax, and reconciliation. Test with sandbox credentials and test webhooks before production. Preserve the manual flow until the provider has been verified.

## Domain
Keep the existing Site address until the owner purchases a domain. Add and verify the domain in Sites, configure only the DNS records supplied by the hosting service, and validate HTTPS. Add the new exact Supabase redirect URL; retain any old QR URL indefinitely or ensure a permanent redirect that preserves the URL fragment.

## Backups, alerts and release verification
- In the Supabase dashboard review the project's backup retention, recovery options and available point-in-time recovery. Schedule independent encrypted database and Storage-object backups; test restores in a separate environment. Keep JSON exports private; they omit authentication secrets, raw image files, and menu view events.
- Configure external uptime probes for the website and a published test menu, plus alerts for errors, latency, authentication and database health. The V4 operations screen provides an authenticated point-in-time database read check, not continuous monitoring.
- Run frontend regression tests and database RLS tests after each migration. Test two distinct restaurant accounts; verify tenant isolation, anonymous published/unpublished/suspended menu behavior, QR link scanning on mobile, translations, plan upgrades and expiry, export permissions, and real email delivery. Verify actual checkout and restoration after external setup.
- Do not declare the service production-ready until these external prerequisites and legal review are completed.
