# MenuTap V6.0 — Next.js edition

Portable source export of the deployed MenuTap V6.0 Business Suite (source revision
`f7d667c7c06447a4139a73168a8edbf15bb561b7`). The existing hosted site is unchanged.

## Stack and architecture

- Next.js App Router, React and JavaScript.
- Supabase Auth, Postgres with row-level security, and Storage.
- Next.js renders the document, metadata, global CSS and client application mount.
- The original, editable V6.0 JavaScript feature modules execute in the browser
  after React mounts. This is a compatibility port, not a from-scratch rewrite
  of every view as React components. Existing hash routes and QR links remain
  supported. No new server-side API is introduced.
- The browser uses a Supabase **publishable** key, and database RLS/trigger
  restrictions (not browser role checks) are authoritative.

## Quick start

Install Node.js 20.9+ (a supported LTS version is recommended) and npm. Extract the ZIP,
open a terminal in the `menutap-nextjs` directory, then:

```sh
npm ci
```

Copy `.env.example` to `.env.local`:

- Windows PowerShell: `Copy-Item .env.example .env.local`
- macOS/Linux: `cp .env.example .env.local`

The example references the existing MenuTap Supabase project's public endpoint
and publishable key. **This connects to the existing live backend.** Use a
separate Supabase project for isolated development or testing where possible.
Never paste a database password, personal access token, Supabase secret key or
service-role key into a NEXT_PUBLIC variable.

```sh
npm run dev
```

Open http://localhost:3000. Public demo: http://localhost:3000/#menu.
Admin: http://localhost:3000/#admin. Business: http://localhost:3000/#business.
Platform admin: http://localhost:3000/#platform (requires an authorized account).

Add the exact local development URL to **Authentication > URL Configuration >
Redirect URLs** in the Supabase dashboard before testing email confirmation or
password-reset links. Keep the live URL and existing redirect settings.

## Run tests and production build

```sh
npm test
npm run build
npm start
```

The included suites cover menu rendering and normalization, onboarding, import
validation, billing permissions, role restrictions, schedules, customer
engagement, QR decoding/PDF generation and the Next.js asset layout. Database
RLS must also be verified in the target project. Real authenticated browser and
email-delivery tests remain necessary before launch.

Deploy as a standard Next.js application using Node hosting (e.g. your own VPS
with a reverse proxy, or a managed Next.js hosting provider). Set both public
environment variables in the build environment, build again, and configure the
new HTTPS origin in Supabase's redirect allowlist. The app currently expects a
root-path deployment. Old physical QR codes contain the original site origin;
keep that origin served or create an appropriate redirect preserving the hash.

## Folder structure

```
app/
  layout.jsx          Next.js root document and metadata
  page.jsx            App Router home page
  globals.css         Responsive MenuTap styling
components/
  MenuTapApp.jsx      React mount and ordered feature runtime loading
public/
  assets/             Food photos and Excel template
  menutap/            Editable application feature modules and library bundles
src/
  qr-tools.js         Source for QR export bundle
  xlsx-reader.js      Source for Excel reader bundle
supabase/             SQL schema, RLS, entitlement and feature migrations
tests/                Regression and QR/PDF tests
docs/                 Feature notes, launch runbook and draft legal text
```

Feature modules include `app.js` (dashboard and menu management), `global.js`
(global landing, menu templates, localization), `live.js` (auth and persistence),
`billing.js`, `ops.js` (admin and exports), `import.js`, `qr-studio.js`,
`onboarding.js`, `smart.js`, `engagement.js`, and `business.js`.

For QR and Excel library edits, rebuild their browser bundles with
`npm run build:qr` and `npm run build:import`.

## Supabase setup for a fresh development project

**Do not run these migrations again against the existing live database**;
they were already applied there. For a brand-new Supabase project, follow the
SQL files in the indicated order:

1. `supabase/menutap_schema.sql`
2. `supabase/menutap_v3.sql`
3. `supabase/menutap_v3_suspension_fix.sql`
4. `supabase/menutap_v4.sql`
5. `supabase/menutap_v5_4_feedback.sql`
6. `supabase/menutap_v6_business.sql`

Review each migration in the SQL editor and apply once. The SQL includes
tenant and staff authorization policies, billing entitlements and storage
configuration. Enable email verification and configure the allowed redirect
URLs and SMTP as appropriate. Replace the two environment variables with
the new project's URL and publishable key.

To create a platform administrator, first register and verify the intended
account in that new project, then obtain its UUID from Supabase Authentication.
Run the following as the project database administrator with the intended
verified account UUID, not as an untrusted browser client:

```sql
insert into public.menutap_admins(user_id)
values ('YOUR-VERIFIED-USER-UUID'::uuid);
```

No production user data, images uploaded by customers, database dumps, service
role keys, SMTP credentials, payment secrets, or platform login passwords are
included in this export. Existing public sample images are included.

## Launch limitations

- Subscription requests and recorded payments are manual; a merchant payment
  provider and verified webhook implementation have not been integrated.
- Staff invitations are claimed by a matching verified account, but invitation
  emails are not sent automatically.
- Legal documents in docs/ are drafts; business details and legal review are
  required. Production Auth email and reset delivery require tested SMTP.
- Supabase RLS, storage access, backups, end-to-end testing, payment flow and
  operational monitoring should be validated before commercial launch.
