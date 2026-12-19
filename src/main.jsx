import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Admin from './Admin.jsx';
import SellerPortal from './SellerPortal.jsx';
import BusinessProfile from './BusinessProfile.jsx';
import ReviewInvitePage from './ReviewInvitePage.jsx';
import './style.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(error => console.warn('App offline support unavailable:', error)));
}

const path = window.location.pathname.replace(/\/$/,'');
const reviewInviteMatch = path.match(/^\/review\/([^/]+)$/);
const businessReviewsMatch = path.match(/^\/business\/([^/]+)\/reviews$/);
const businessReviewsId = businessReviewsMatch ? decodeURIComponent(businessReviewsMatch[1]) : '';
const Root = path === '/admin' ? Admin : path === '/seller' ? SellerPortal : App;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {reviewInviteMatch
      ? <ReviewInvitePage token={decodeURIComponent(reviewInviteMatch[1])}/>
      : businessReviewsMatch
        ? <BusinessProfile
            id={businessReviewsId}
            reviewsOnly
            onBack={() => { window.location.href = '/business/' + encodeURIComponent(businessReviewsId); }}
          />
        : <Root/>}
  </React.StrictMode>
);
