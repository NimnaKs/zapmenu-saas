import { headers } from 'next/headers';
import PricingPageClient from '../../components/PricingPageClient';
import { detectCountryFromHeaders } from '../../lib/country';

export const metadata = {
  title: 'Pricing — ZapMenu',
  description:
    'Simple, localized subscription plans for ZapMenu. Start with a 7-day free trial on Starter, Pro, or Advanced.',
};

export default async function PricingPage() {
  const headersList = await headers();
  const detectedCountry = detectCountryFromHeaders(headersList);

  return <PricingPageClient detectedCountry={detectedCountry} />;
}
