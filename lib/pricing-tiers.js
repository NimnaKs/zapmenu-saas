/**
 * Editable ZapMenu subscription tiers mapped to Paddle price IDs.
 *
 * @typedef {Object} Tier
 * @property {'Starter' | 'Pro' | 'Advanced'} name
 * @property {string} description
 * @property {string[]} features
 * @property {{ month: string, year: string }} priceId
 * @property {boolean} [featured]
 * @property {string} [badge]
 */

/** @type {Tier[]} */
export const PRICING_TIERS = [
  {
    name: 'Starter',
    description: 'For independent cafés and single-location bistros launching their first digital QR menu.',
    features: [
      '7-day free trial included',
      'Instant digital QR menu & live updates',
      'Print-ready table cards, stickers & A4 PDFs',
      'Dietary labels & mobile search',
      'Bulk Excel / CSV menu import',
    ],
    priceId: {
      month: process.env.NEXT_PUBLIC_PADDLE_STARTER_MONTHLY_PRICE_ID?.trim() || '',
      year: process.env.NEXT_PUBLIC_PADDLE_STARTER_ANNUAL_PRICE_ID?.trim() || '',
    },
  },
  {
    name: 'Pro',
    description: 'For growing restaurants that want custom branding, multiple guest languages, and analytics.',
    featured: true,
    badge: 'Most popular',
    features: [
      '7-day free trial included',
      'Unlimited menu items & categories',
      'All 4 themes (Studio, Noir, Paper, Pop)',
      'Custom logo, cover photo & 13+ languages',
      'Smart schedules, happy-hour offers & analytics',
    ],
    priceId: {
      month: process.env.NEXT_PUBLIC_PADDLE_PRO_MONTHLY_PRICE_ID?.trim() || '',
      year: process.env.NEXT_PUBLIC_PADDLE_PRO_ANNUAL_PRICE_ID?.trim() || '',
    },
  },
  {
    name: 'Advanced',
    description: 'For multi-location hospitality groups managing branches, staff roles, and high-volume dining.',
    features: [
      '7-day free trial included',
      'Everything in Pro across up to 10 locations',
      'Up to 20 team members per location with roles',
      'WhatsApp table ordering & guest feedback',
      'Group-wide menu & analytics oversight',
    ],
    priceId: {
      month: process.env.NEXT_PUBLIC_PADDLE_ADVANCED_MONTHLY_PRICE_ID?.trim() || '',
      year: process.env.NEXT_PUBLIC_PADDLE_ADVANCED_ANNUAL_PRICE_ID?.trim() || '',
    },
  },
];

/**
 * Validates that every configured tier has both monthly and annual Paddle price IDs.
 * Fails loudly so misconfigured environments are caught immediately.
 */
export function validatePricingTiers(tiers = PRICING_TIERS) {
  const missing = [];
  for (const tier of tiers) {
    if (!tier.priceId.month) missing.push(`${tier.name} monthly price ID`);
    if (!tier.priceId.year) missing.push(`${tier.name} annual price ID`);
  }
  if (missing.length > 0) {
    throw new Error(`Missing Paddle price ID environment variables: ${missing.join(', ')}.`);
  }
  return tiers;
}
