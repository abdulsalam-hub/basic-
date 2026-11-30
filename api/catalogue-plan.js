const PRICE_KOBO = Number(process.env.NAIJASHELF_CATALOGUE_PRICE_KOBO || 0);
const DURATION_DAYS = 30;

export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  const configured =
    Number.isSafeInteger(PRICE_KOBO) &&
    PRICE_KOBO > 0 &&
    Boolean(process.env.PAYSTACK_SECRET_KEY) &&
    Boolean(process.env.FIREBASE_CLIENT_EMAIL) &&
    Boolean(process.env.FIREBASE_PRIVATE_KEY);

  return response.status(200).json({
    configured,
    currency: 'NGN',
    priceKobo: Number.isSafeInteger(PRICE_KOBO) && PRICE_KOBO > 0 ? PRICE_KOBO : 0,
    priceNaira: Number.isSafeInteger(PRICE_KOBO) && PRICE_KOBO > 0 ? PRICE_KOBO / 100 : 0,
    durationDays: DURATION_DAYS
  });
}
