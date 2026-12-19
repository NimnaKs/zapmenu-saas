/**
 * Extracts a validated 2-letter ISO 3166-1 alpha-2 country code from incoming
 * HTTP request headers (Vercel, Cloudflare, CloudFront, or reverse proxy).
 *
 * Returns `null` if no valid country header is present so the client omits
 * `address.countryCode` and lets Paddle.PricePreview() auto-detect by IP.
 * Never returns an internal sentinel like "OTHERS" or "XX".
 */

const COUNTRY_HEADERS = [
  'x-vercel-ip-country',
  'cf-ipcountry',
  'cloudfront-viewer-country',
  'x-country-code',
];

const INVALID_SENTINELS = new Set(['XX', 'T1', 'A1', 'A2', 'O1']);

export function detectCountryFromHeaders(headersList) {
  if (!headersList || typeof headersList.get !== 'function') return null;

  for (const headerName of COUNTRY_HEADERS) {
    const raw = headersList.get(headerName);
    if (!raw) continue;
    const code = raw.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && !INVALID_SENTINELS.has(code)) {
      return code;
    }
  }

  return null;
}
