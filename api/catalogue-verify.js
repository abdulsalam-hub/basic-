import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminServices, requireVerifiedUser, sendApiError } from './_lib/firebaseAdmin.js';

const PRICE_KOBO = Number(process.env.NAIJASHELF_CATALOGUE_PRICE_KOBO || 0);
const DURATION_DAYS = 30;

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const user = await requireVerifiedUser(request);
    const reference = String(request.body?.reference || '').trim();
    if (!/^NSCAT_[a-f0-9]{32}$/i.test(reference)) {
      return response.status(400).json({ error: 'Invalid payment reference.' });
    }
    if (!Number.isSafeInteger(PRICE_KOBO) || PRICE_KOBO <= 0 || !process.env.PAYSTACK_SECRET_KEY) {
      return response.status(503).json({ error: 'The catalogue subscription is not configured.' });
    }

    const verificationResponse = await fetch(
      'https://api.paystack.co/transaction/verify/' + encodeURIComponent(reference),
      { headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY } }
    );
    const verification = await verificationResponse.json();
    const payment = verification.data;

    if (!verificationResponse.ok || verification.status !== true || !payment) {
      return response.status(502).json({ error: 'Paystack could not verify this payment. Please retry.' });
    }
    if (
      payment.status !== 'success' ||
      payment.reference !== reference ||
      Number(payment.amount) !== PRICE_KOBO ||
      payment.currency !== 'NGN' ||
      String(payment.customer?.email || '').toLowerCase() !== String(user.email).toLowerCase()
    ) {
      return response.status(400).json({ error: 'This payment does not match the expected amount or seller account.' });
    }

    const metadata = payment.metadata || {};
    const businessId = String(metadata.businessId || '').trim();
    if (!businessId || metadata.uid !== user.uid || metadata.plan !== 'catalogue-30-days') {
      return response.status(403).json({ error: 'The payment is not linked to this seller and business.' });
    }

    const { db } = getAdminServices();
    const ownershipRef = db.doc('businessOwnership/' + businessId);
    const businessRef = db.doc('businesses/' + businessId);
    const subscriptionRef = db.doc('businessSubscriptions/' + businessId);
    const paymentRef = db.doc('paystackCataloguePayments/' + reference);

    const activation = await db.runTransaction(async transaction => {
      const [ownership, business, existingPayment, subscription] = await Promise.all([
        transaction.get(ownershipRef),
        transaction.get(businessRef),
        transaction.get(paymentRef),
        transaction.get(subscriptionRef)
      ]);

      if (!ownership.exists || ownership.data().ownerUid !== user.uid) {
        const error = new Error('This business is not linked to your seller account.');
        error.statusCode = 403;
        throw error;
      }
      if (!business.exists || business.data().status !== 'approved') {
        const error = new Error('Only approved business listings can subscribe.');
        error.statusCode = 404;
        throw error;
      }

      if (existingPayment.exists) {
        const saved = existingPayment.data();
        if (saved.uid !== user.uid || saved.businessId !== businessId) {
          const error = new Error('This payment reference has already been used.');
          error.statusCode = 409;
          throw error;
        }
        return {
          businessId,
          expiresAt: saved.expiresAt?.toDate?.().toISOString() || null,
          alreadyApplied: true
        };
      }

      const now = Timestamp.now();
      const oldExpiry = subscription.data()?.expiresAt;
      const baseMillis = oldExpiry?.toMillis?.() > now.toMillis()
        ? oldExpiry.toMillis()
        : now.toMillis();
      const expiresAt = Timestamp.fromMillis(baseMillis + DURATION_DAYS * 24 * 60 * 60 * 1000);
      const startedAt = subscription.data()?.startedAt || now;

      transaction.set(subscriptionRef, {
        businessId,
        sellerUid: user.uid,
        plan: 'catalogue-30-days',
        status: 'active',
        startedAt,
        expiresAt,
        amountKobo: PRICE_KOBO,
        currency: 'NGN',
        lastPaymentReference: reference,
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });

      transaction.create(paymentRef, {
        reference,
        businessId,
        uid: user.uid,
        amountKobo: PRICE_KOBO,
        currency: 'NGN',
        status: 'success',
        expiresAt,
        paidAt: payment.paid_at || null,
        recordedAt: FieldValue.serverTimestamp()
      });

      return { businessId, expiresAt: expiresAt.toDate().toISOString(), alreadyApplied: false };
    });

    return response.status(200).json({ success: true, ...activation });
  } catch (error) {
    return sendApiError(response, error, 'Could not verify and activate the catalogue subscription.');
  }
}
