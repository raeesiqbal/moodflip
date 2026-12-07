import { normalizeCountryCode } from '@/lib/payments/country';

export const dynamic = 'force-dynamic';

const consentCountries = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE',
  'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT',
  'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB',
]);

export async function GET(request: Request) {
  const country = normalizeCountryCode(
    (request as Request & { cf?: { country?: string } }).cf?.country ||
    request.headers.get('cf-ipcountry'),
  );
  const regionName = country ? new Intl.DisplayNames(['en'], { type: 'region' }).of(country) : null;
  const unknown = !country || country === 'ZZ' || regionName === country;
  return Response.json({ requiresConsent: unknown || consentCountries.has(country!) }, {
    headers: { 'Cache-Control': 'private, no-store', Vary: 'CF-IPCountry' },
  });
}
