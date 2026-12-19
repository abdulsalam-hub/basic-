import { getAdminServices, sendApiError } from './_lib/firebaseAdmin.js';

const toIsoString = value => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  response.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');

  try {
    const { db } = getAdminServices();
    const snapshot = await db.collectionGroup('updates')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    const candidates = snapshot.docs.filter(item => item.data().status === 'published');
    const businesses = new Map();

    for (const item of candidates) {
      const parts = item.ref.path.split('/');
      if (parts.length !== 4 || parts[0] !== 'businesses' || parts[2] !== 'updates') continue;
      const businessId = parts[1];
      if (!businesses.has(businessId)) {
        businesses.set(businessId, db.collection('businesses').doc(businessId));
      }
    }

    const businessSnapshots = await Promise.all(
      [...businesses.entries()].map(async ([id, ref]) => [id, await ref.get()])
    );
    const approvedBusinessIds = new Set(
      businessSnapshots
        .filter(([, item]) => item.exists && item.data()?.status === 'approved')
        .map(([id]) => id)
    );

    const posts = candidates
      .filter(item => {
        const parts = item.ref.path.split('/');
        return parts.length === 4 && parts[0] === 'businesses' &&
          parts[2] === 'updates' && approvedBusinessIds.has(parts[1]);
      })
      .map(item => {
        const data = item.data();
        const businessId = item.ref.parent.parent.id;
        const businessSnapshot = businessSnapshots.find(([id]) => id === businessId)?.[1];
        return {
          id: item.id,
          businessId,
          businessName: data.businessName || businessSnapshot?.data()?.name || 'NaijaShelf business',
          text: typeof data.text === 'string' ? data.text : '',
          type: ['offer', 'event'].includes(data.type) ? data.type : 'update',
          imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
          createdAt: toIsoString(data.createdAt)
        };
      })
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    return response.status(200).json({ posts });
  } catch (error) {
    return sendApiError(response, error, 'Could not load community updates.');
  }
}
