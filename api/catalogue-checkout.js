import { randomUUID } from 'node:crypto';
import { getAdminServices, requireVerifiedUser, sendApiError } from './_lib/firebaseAdmin.js';

const PRICE_KOBO = Number(process.env.NAIJASHELF_CATALOGUE_PRICE_KOBO || 0);

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const user = await requireVerifiedUser(request);
    const businessId = String(request.body?.businessId || '').trim();
    if (!businessId || businessId.length > 128) {
      return response.status(400).json({ error: 'Choose a valid business listing.' });
    }
    if (!Number.isSafeInteger(PRICE_KOBO) || PRICE_KOBO <= 0 || !process.env.PAYSTACK_SECRET_KEY) {
      return response.status(503).json({ error: 'The NaijaShelf catalogue subscription has not been configured yet.' });
    }

    const { db } = getAdminServices();
    const [ownership, business] = await Promise.all([
      db.doc('businessOwnership/' + businessId).get(),
      db.doc('businesses/' + businessId).get()
    ]);

    if (!ownership.exists || ownership.data().ownerUid !== user.uid) {
      return response.status(403).json({ error: 'This business is not linked to your seller account.' });
    }
    if (!business.exists || business.data().status !== 'approved') {
      return response.status(404).json({ error: 'Only approved business listings can subscribe.' });
    }

    const reference = 'NSCAT_' + randomUUID().replace(/-/g, '');
    const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: user.email,
        amount: PRICE_KOBO,
        currency: 'NGN',
        reference,
        callback_url: 'https://naijashelf.vercel.app/seller',
        metadata: {
          uid: user.uid,
          businessId,
          plan: 'catalogue-30-days',
          durationDays: 30
        }
      })
    });

    const result = await paystackResponse.json();
    if (!paystackResponse.ok || result.status !== true || !result.data?.authorization_url) {
      console.error('Paystack initialization failed:', result.message || paystackResponse.status);
      return response.status(502).json({ error: 'Paystack could not start the payment. Please try again.' });
    }

    return response.status(200).json({
      authorizationUrl: result.data.authorization_url,
      reference
    });
  } catch (error) {
    return sendApiError(response, error, 'Could not prepare your subscription payment.');
  }
}
