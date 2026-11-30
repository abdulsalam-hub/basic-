import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

let cachedServices;

export function getAdminServices() {
  if (cachedServices) return cachedServices;

  const projectId = process.env.FIREBASE_PROJECT_ID || 'naijaself';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!clientEmail || !privateKey) {
    const error = new Error('Firebase Admin credentials are not configured.');
    error.statusCode = 503;
    throw error;
  }

  const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
        projectId
      });

  cachedServices = {
    auth: getAuth(app),
    db: getFirestore(app)
  };
  return cachedServices;
}

export async function requireVerifiedUser(request) {
  const header = request.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    const error = new Error('Sign in is required.');
    error.statusCode = 401;
    throw error;
  }

  const { auth } = getAdminServices();
  const user = await auth.verifyIdToken(token);
  if (!user.email || user.email_verified !== true) {
    const error = new Error('Verify your seller email before continuing.');
    error.statusCode = 403;
    throw error;
  }
  return user;
}

export function sendApiError(response, error, fallback = 'The request could not be completed.') {
  const status = Number(error?.statusCode) || 500;
  if (status >= 500) console.error('NaijaShelf API error:', error);
  response.status(status).json({
    error: status >= 500 ? fallback : (error.message || fallback)
  });
}
