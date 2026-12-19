import { useEffect, useMemo, useState } from 'react';
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp,
  setDoc, Timestamp, updateDoc, where
} from 'firebase/firestore';
import {
  ArrowUpRight, Copy, ExternalLink, ImagePlus, Link2, MessageCircle,
  Package, RefreshCw, ShieldCheck, Star, Trash2, Upload, Wallet, CalendarDays, Megaphone
} from 'lucide-react';
import { db } from './firebase.js';
import './seller-features.css';

const clean = value => String(value || '').trim();
const formatMoney = value => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', maximumFractionDigits: 0
}).format(Number(value) || 0);

function makeToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

export default function SellerFeatures({ user, businesses }) {
  const [businessId, setBusinessId] = useState('');
  const [invitations, setInvitations] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [bookingRequests, setBookingRequests] = useState([]);
  const [postText, setPostText] = useState('');
  const [postType, setPostType] = useState('update');
  const [postImageFile, setPostImageFile] = useState(null);
  const [postImagePreview, setPostImagePreview] = useState('');
  const [subscription, setSubscription] = useState(null);
  const [plan, setPlan] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [customerLabel, setCustomerLabel] = useState('');
  const [form, setForm] = useState({
    name: '', type: 'product', description: '', priceNaira: '',
    location: '', imageUrl: ''
  });
  const [imageFile, setImageFile] = useState(null);
  const [editingItem, setEditingItem] = useState('');
  const [tab, setTab] = useState('reviews');

  const business = businesses.find(item => item.id === businessId) || businesses[0] || null;

  useEffect(() => {
    if (!postImageFile) {
      setPostImagePreview('');
      return undefined;
    }
    const previewUrl = URL.createObjectURL(postImageFile);
    setPostImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [postImageFile]);
  const expiresAt = subscription?.expiresAt?.toDate?.() || null;
  const subscriptionActive = subscription?.status === 'active' && expiresAt && expiresAt > new Date();
  const subscriptionExpired = subscription?.status === 'active' && expiresAt && expiresAt <= new Date();

  useEffect(() => {
    if (!businessId && businesses.length) setBusinessId(businesses[0].id);
    if (businessId && !businesses.some(item => item.id === businessId) && businesses.length) {
      setBusinessId(businesses[0].id);
    }
  }, [businessId, businesses]);

  useEffect(() => {
    let active = true;
    setLoadingPlan(true);
    fetch('/api/catalogue-plan', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load the catalogue plan.');
        if (active) setPlan(result);
      })
      .catch(err => { if (active) setPlan({ configured: false, error: err.message }); })
      .finally(() => { if (active) setLoadingPlan(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    const url = new URL(window.location.href);
    const reference = url.searchParams.get('reference') || url.searchParams.get('trxref');
    if (!reference || !reference.startsWith('NSCAT_')) return;

    let active = true;
    (async () => {
      setWorking('verify');
      setError('');
      setNotice('Confirming your Paystack payment…');
      let verified = false;
      try {
        const idToken = await user.getIdToken();
        const response = await fetch('/api/catalogue-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
          body: JSON.stringify({ reference })
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || 'Payment verification failed.');
        if (!active) return;
        verified = true;
        setBusinessId(result.businessId);
        setNotice('Payment confirmed. Your product and service catalogue is now active for 30 days.');
      } catch (err) {
        if (active) {
          setNotice('');
          setError(err.message || 'Could not verify your payment. Please contact NaijaShelf support with your payment reference.');
        }
      } finally {
        if (active) setWorking('');
        if (verified) window.history.replaceState({}, '', '/seller');
      }
    })();
    return () => { active = false; };
  }, [user?.uid]);

  useEffect(() => {
    if (!business || !user?.uid) {
      setInvitations([]);
      setCatalogue([]);
      setUpdates([]);
      setBookingRequests([]);
      setSubscription(null);
      return;
    }
    setError('');
    const stopInvitations = onSnapshot(
      query(collection(db, 'reviewInvitations'), where('sellerUid', '==', user.uid)),
      snapshot => setInvitations(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
        .filter(item => item.businessId === business.id)
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))),
      err => { console.error('Review invitation load failed:', err); setError('Could not load your review links. Check that the latest Firestore Rules are published.'); }
    );
    const stopCatalogue = onSnapshot(
      collection(db, 'businesses', business.id, 'catalogueItems'),
      snapshot => setCatalogue(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))),
      err => { console.error('Catalogue load failed:', err); setError('Could not load your catalogue. Check that the latest Firestore Rules are published.'); }
    );
    const stopUpdates = onSnapshot(
      collection(db, 'businesses', business.id, 'updates'),
      snapshot => setUpdates(snapshot.docs.map(item => ({ id: item.id, ...item.data() })).sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0))),
      err => { console.error('Business update load failed:', err); setError('Could not load your business updates. Check the latest Firestore Rules.'); }
    );
    const stopBookings = onSnapshot(
      query(collection(db, 'serviceBookings'), where('businessId', '==', business.id)),
      snapshot => setBookingRequests(snapshot.docs.map(item => ({ id: item.id, ...item.data() })).sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0))),
      err => { console.error('Booking request load failed:', err); setError('Could not load booking requests. Check the latest Firestore Rules.'); }
    );
    const stopSubscription = onSnapshot(
      doc(db, 'businessSubscriptions', business.id),
      snapshot => setSubscription(snapshot.exists() ? snapshot.data() : null),
      err => { console.error('Subscription load failed:', err); setError('Subscription status could not be loaded.'); }
    );
    return () => { stopInvitations(); stopCatalogue(); stopUpdates(); stopBookings(); stopSubscription(); };
  }, [business?.id, user?.uid]);

  const openInvitations = useMemo(() => invitations.filter(item =>
    item.status === 'open' && (!item.expiresAt?.toDate || item.expiresAt.toDate() > new Date())
  ).length, [invitations]);

  async function createReviewLink(event) {
    event.preventDefault();
    if (!business) return;
    const label = clean(customerLabel);
    if (label.length > 60) { setError('The customer or order label must be 60 characters or fewer.'); return; }
    setWorking('invite');
    setError('');
    setNotice('');
    try {
      const token = makeToken();
      await setDoc(doc(db, 'reviewInvitations', token), {
        businessId: business.id,
        businessName: business.name,
        sellerUid: user.uid,
        customerLabel: label,
        status: 'open',
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000))
      });
      setCustomerLabel('');
      setNotice('A new review link is ready. Send it to your customer after delivery.');
    } catch (err) {
      console.error('Review link creation failed:', err);
      setError(err.code === 'permission-denied'
        ? 'NaijaShelf could not create the link. Confirm this business is linked to your seller account and publish the latest Firestore Rules.'
        : err.message || 'Could not create a review link.');
    } finally { setWorking(''); }
  }

  async function copyReviewLink(token) {
    const link = window.location.origin + '/review/' + token;
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Review link copied. You can paste it into WhatsApp or a message.');
    } catch {
      setNotice('Copy this review link: ' + link);
    }
  }

  async function startSubscription() {
    if (!business || !plan?.configured) return;
    setWorking('checkout');
    setError('');
    setNotice('');
    try {
      const idToken = await user.getIdToken();
      const response = await fetch('/api/catalogue-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
        body: JSON.stringify({ businessId: business.id })
      });
      const result = await response.json();
      if (!response.ok || !result.authorizationUrl) throw new Error(result.error || 'Could not start subscription payment.');
      window.location.assign(result.authorizationUrl);
    } catch (err) {
      setError(err.message || 'Could not start payment. Please try again.');
      setWorking('');
    }
  }

  async function uploadCatalogueImage(file) {
    if (!file) return '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Choose a JPG, PNG or WebP image.');
    }
    if (file.size > 5 * 1024 * 1024) throw new Error('The image must be 5 MB or smaller.');
    const body = new FormData();
    body.append('file', file);
    body.append('upload_preset', 'NaijaShelf');
    body.append('folder', 'naijashelf/catalogue/' + business.id);
    const response = await fetch('https://api.cloudinary.com/v1_1/f3sptoih/image/upload', {
      method: 'POST', body
    });
    const result = await response.json();
    if (!response.ok || !result.secure_url) throw new Error(result?.error?.message || 'Image upload failed.');
    return result.secure_url;
  }

  function editItem(item) {
    setEditingItem(item.id);
    setForm({
      name: item.name || '', type: item.type || 'product',
      description: item.description || '', priceNaira: String(item.priceNaira ?? ''),
      location: item.location || '', imageUrl: item.imageUrl || ''
    });
    setImageFile(null);
    setError('');
    setNotice('');
  }

  function resetItemForm() {
    setEditingItem('');
    setForm({ name: '', type: 'product', description: '', priceNaira: '', location: '', imageUrl: '' });
    setImageFile(null);
  }

  async function saveCatalogueItem(event) {
    event.preventDefault();
    if (!business || !subscriptionActive) {
      setError('An active catalogue subscription is required before you can publish products or services.');
      return;
    }
    const name = clean(form.name);
    const description = clean(form.description);
    const location = clean(form.location);
    const priceNaira = Number(form.priceNaira);
    if (name.length < 2 || name.length > 100) { setError('Enter a name between 2 and 100 characters.'); return; }
    if (description.length < 10 || description.length > 700) { setError('Description must be between 10 and 700 characters.'); return; }
    if (!Number.isFinite(priceNaira) || priceNaira < 0 || priceNaira > 100000000000) { setError('Enter a valid price in naira. Use 0 when customers should request a quote.'); return; }
    if (location.length < 2 || location.length > 160) { setError('Enter a location between 2 and 160 characters.'); return; }
    setWorking('item');
    setError('');
    setNotice('');
    try {
      let imageUrl = clean(form.imageUrl);
      if (imageFile) imageUrl = await uploadCatalogueImage(imageFile);
      if (!imageUrl) throw new Error('Upload an image for this product or service.');
      const common = {
        name, type: form.type, description, priceNaira, location, imageUrl,
        status: 'published', updatedAt: serverTimestamp(), updatedBy: user.uid
      };
      if (editingItem) {
        await updateDoc(doc(db, 'businesses', business.id, 'catalogueItems', editingItem), common);
        setNotice('Catalogue item updated and published.');
      } else {
        await addDoc(collection(db, 'businesses', business.id, 'catalogueItems'), {
          ...common, businessId: business.id, sellerUid: user.uid, createdAt: serverTimestamp()
        });
        setNotice('Your product or service has been published on your business profile.');
      }
      resetItemForm();
    } catch (err) {
      console.error('Catalogue save failed:', err);
      setError(err.code === 'permission-denied'
        ? 'Publishing is blocked. Check that your subscription is active and the latest Firestore Rules are published.'
        : err.message || 'Could not save this catalogue item.');
    } finally { setWorking(''); }
  }

  async function removeCatalogueItem(item) {
    if (!window.confirm('Remove "' + item.name + '" from your public catalogue?')) return;
    setWorking(item.id);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'businesses', business.id, 'catalogueItems', item.id));
      if (editingItem === item.id) resetItemForm();
      setNotice('Catalogue item removed.');
    } catch (err) {
      setError(err.code === 'permission-denied' ? 'Could not remove this item. Check the published Firestore Rules.' : err.message);
    } finally { setWorking(''); }
  }

  async function uploadUpdateImage(file) {
    if (!file) return '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Choose a JPG, PNG or WebP photo.');
    }
    if (file.size > 5 * 1024 * 1024) throw new Error('The photo must be 5 MB or smaller.');
    const body = new FormData();
    body.append('file', file);
    body.append('upload_preset', 'NaijaShelf');
    body.append('folder', 'naijashelf/updates/' + business.id);
    const response = await fetch('https://api.cloudinary.com/v1_1/f3sptoih/image/upload', {
      method: 'POST', body
    });
    const result = await response.json();
    if (!response.ok || !result.secure_url) throw new Error(result?.error?.message || 'Photo upload failed.');
    return result.secure_url;
  }

  async function publishUpdate(event) {
    event.preventDefault();
    const text = clean(postText);
    if (text.length > 500 || (text.length < 10 && !postImageFile)) {
      setError('Add a caption of at least 10 characters, or attach a photo to publish a photo-only post. Captions can be up to 500 characters.');
      return;
    }
    if (postImageFile && !['image/jpeg', 'image/png', 'image/webp'].includes(postImageFile.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      return;
    }
    if (postImageFile && postImageFile.size > 5 * 1024 * 1024) {
      setError('The photo must be 5 MB or smaller.');
      return;
    }
    setWorking('post'); setError(''); setNotice('');
    try {
      const imageUrl = postImageFile ? await uploadUpdateImage(postImageFile) : '';
      const post = {
        businessId: business.id, businessName: business.name, sellerUid: user.uid,
        text, type: postType, status: 'published', createdAt: serverTimestamp()
      };
      if (imageUrl) post.imageUrl = imageUrl;
      await addDoc(collection(db, 'businesses', business.id, 'updates'), post);
      setPostText(''); setPostType('update'); setPostImageFile(null);
      setNotice('Your post is live on the NaijaShelf community feed and your business profile.');
    } catch (err) {
      console.error('Business update publish failed:', err);
      setError(err.code === 'permission-denied'
        ? 'Publishing was blocked. Confirm your account owns this business and publish the latest Firestore Rules.'
        : err.message || 'Could not publish this post. Please try again.');
    } finally { setWorking(''); }
  }

  async function removeUpdate(item) {
    if (!window.confirm('Remove this update from your public business page?')) return;
    setWorking(item.id); setError(''); setNotice('');
    try { await deleteDoc(doc(db, 'businesses', business.id, 'updates', item.id)); setNotice('Update removed.'); }
    catch (err) { setError('Could not remove this update. Check the published Firestore Rules.'); }
    finally { setWorking(''); }
  }

  async function changeBookingStatus(item, status) {
    setWorking(item.id); setError(''); setNotice('');
    try { await updateDoc(doc(db, 'serviceBookings', item.id), { status, updatedAt: serverTimestamp() }); setNotice('Booking request updated to ' + status + '.'); }
    catch (err) { console.error('Booking status update failed:', err); setError('Could not update this booking. Check the published Firestore Rules.'); }
    finally { setWorking(''); }
  }

  const activeItems = catalogue.filter(item => item.status === 'published').length;

  return <section className="seller-features">
    {businesses.length > 1 && <label className="seller-feature-business-select">Manage business
      <select value={business?.id || ''} onChange={event => { setBusinessId(event.target.value); resetItemForm(); }}>
        {businesses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    {!business ? <p className="seller-muted">Link an approved business to access customer trust tools and the product catalogue.</p> : <>
      <div className="seller-feature-tabs">
        <button type="button" className={tab === 'reviews' ? 'active' : ''} onClick={() => setTab('reviews')}><Star size={14}/> Customer reviews</button>
        <button type="button" className={tab === 'catalogue' ? 'active' : ''} onClick={() => setTab('catalogue')}><Package size={14}/> Products & services</button>
        <button type="button" className={tab === 'updates' ? 'active' : ''} onClick={() => setTab('updates')}><Megaphone size={14}/> Business updates</button>
        <button type="button" className={tab === 'bookings' ? 'active' : ''} onClick={() => setTab('bookings')}><CalendarDays size={14}/> Bookings ({bookingRequests.filter(item => item.status === 'pending').length})</button>
      </div>
      {error && <p className="seller-error" role="alert">{error}</p>}
      {notice && <p className="seller-success" role="status">{notice}</p>}

      {tab === 'reviews' ? <div className="seller-feature-panel">
        <div className="seller-feature-heading"><div><span className="seller-kicker">AFTER-SERVICE FEEDBACK</span><h3>Customer review links</h3><p>Send a unique NaijaShelf review link after each completed order or service. Customers can rate and comment without creating an account.</p></div><span className="seller-feature-count">{openInvitations} open</span></div>
        <form className="seller-feature-link-form" onSubmit={createReviewLink}>
          <label>Customer or order label <span>(optional, private to your dashboard)</span>
            <input maxLength="60" value={customerLabel} onChange={event => setCustomerLabel(event.target.value)} placeholder="e.g. Order 104 or Amina"/>
          </label>
          <button type="submit" disabled={working === 'invite'}><Link2 size={15}/>{working === 'invite' ? 'Creating link…' : 'Create review link'}</button>
        </form>
        <div className="seller-feature-info"><ShieldCheck size={15}/><span>Each link can be used once and expires after 90 days. Reviews are moderated before publication. A seller-issued link shows that the reviewer received an invitation, not proof of a verified purchase.</span></div>
        <div className="seller-invitation-list">
          <div className="seller-list-heading"><b>Your review links</b><a href={'/business/' + encodeURIComponent(business.id) + '/reviews'}>View public reviews <ArrowUpRight size={14}/></a></div>
          {!invitations.length ? <p className="seller-muted">No review links created yet. Create one after your next service delivery.</p> : invitations.map(item => {
            const link = window.location.origin + '/review/' + item.id;
            const expired = item.expiresAt?.toDate && item.expiresAt.toDate() <= new Date();
            return <article className="seller-invitation-row" key={item.id}>
              <div><b>{item.customerLabel || 'Customer review request'}</b><small>{item.createdAt?.toDate?.().toLocaleDateString() || 'Created recently'} · {expired ? 'Expired' : item.status === 'used' ? 'Reviewed' : 'Awaiting customer'}</small></div>
              {item.status === 'open' && !expired ? <div className="seller-invitation-actions">
                <button type="button" onClick={() => copyReviewLink(item.id)}><Copy size={13}/> Copy</button>
                <a href={'https://wa.me/?text=' + encodeURIComponent('Thank you for choosing ' + business.name + '. Please share your experience on NaijaShelf: ' + link)} target="_blank" rel="noopener noreferrer"><MessageCircle size={13}/> WhatsApp</a>
              </div> : <span className="seller-invitation-used">{expired ? 'Expired' : 'Submitted'}</span>}
            </article>;
          })}
        </div>
      </div> : tab === 'catalogue' ? <div className="seller-feature-panel">
        <div className="seller-feature-heading"><div><span className="seller-kicker">SELLER CATALOGUE</span><h3>Your products & services</h3><p>Publish images, descriptions, prices and locations on your NaijaShelf profile.</p></div><span className="seller-feature-count">{activeItems} {subscriptionActive ? 'live' : 'saved'}</span></div>
        <div className={'seller-subscription-card ' + (subscriptionActive ? 'is-active' : '')}>
          <div className="seller-subscription-icon"><Wallet size={20}/></div>
          <div className="seller-subscription-copy">
            <b>{subscriptionActive ? 'Catalogue subscription active' : subscriptionExpired ? 'Your catalogue subscription has expired' : 'Unlock your product and service catalogue'}</b>
            <span>{subscriptionActive ? 'Your listings can be published until ' + expiresAt.toLocaleDateString() + '.' : 'A paid subscription is required to upload and publish catalogue items.'}</span>
            {!subscriptionActive && plan?.configured && <strong>{formatMoney(plan.priceNaira)} / 30 days</strong>}
            {!subscriptionActive && !loadingPlan && !plan?.configured && <strong>Subscription plan setup is required</strong>}
          </div>
          {!subscriptionActive && <button type="button" onClick={startSubscription} disabled={working === 'checkout' || loadingPlan || !plan?.configured}>
            {working === 'checkout' ? 'Opening Paystack…' : subscriptionExpired ? 'Renew subscription' : 'Subscribe with Paystack'}
          </button>}
          {subscriptionActive && <span className="seller-active-label">Active</span>}
        </div>
        {!loadingPlan && !plan?.configured && <p className="seller-muted">The payment plan is not configured yet. NaijaShelf will enable checkout after the Paystack secret, Firebase server credentials and subscription price are added securely in Vercel.</p>}
        {subscriptionActive && <form className="seller-catalogue-form" onSubmit={saveCatalogueItem}>
          <h4>{editingItem ? 'Edit catalogue item' : 'Add a product or service'}</h4>
          <div className="seller-catalogue-grid">
            <label>Listing name<input required maxLength="100" value={form.name} onChange={event => setForm(state => ({ ...state, name: event.target.value }))} placeholder="e.g. Website design"/></label>
            <label>Type<select value={form.type} onChange={event => setForm(state => ({ ...state, type: event.target.value }))}><option value="product">Product</option><option value="service">Service</option></select></label>
            <label>Price in naira<input required type="number" min="0" step="1" value={form.priceNaira} onChange={event => setForm(state => ({ ...state, priceNaira: event.target.value }))} placeholder="e.g. 25000"/></label>
            <label>Location<input required maxLength="160" value={form.location} onChange={event => setForm(state => ({ ...state, location: event.target.value }))} placeholder="e.g. Ikeja, Lagos"/></label>
          </div>
          <label>Description<textarea required rows="3" maxLength="700" value={form.description} onChange={event => setForm(state => ({ ...state, description: event.target.value }))} placeholder="Describe what the customer receives."/></label>
          <label className="seller-catalogue-image-label"><span><ImagePlus size={15}/> Product or service image</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setImageFile(event.target.files?.[0] || null)}/>{form.imageUrl && !imageFile && <img src={form.imageUrl} alt="Current catalogue item"/>}{imageFile && <small>{imageFile.name} selected</small>}<small>JPG, PNG or WebP · 5 MB maximum</small></label>
          <p className="seller-muted">Enter 0 as the price when customers should contact you for a quote. Images are uploaded to Cloudinary.</p>
          <div className="seller-catalogue-actions"><button type="submit" disabled={working === 'item'}><Upload size={14}/>{working === 'item' ? 'Saving…' : editingItem ? 'Save changes' : 'Publish item'}</button>{editingItem && <button className="seller-catalogue-cancel" type="button" onClick={resetItemForm}>Cancel</button>}</div>
        </form>}
        <div className="seller-catalogue-manage">
          <h4>Published and saved items</h4>
          {!catalogue.length ? <p className="seller-muted">No catalogue items yet.</p> : catalogue.map(item => <article className="seller-catalogue-row" key={item.id}>
            <img src={item.imageUrl} alt="" loading="lazy"/><div><b>{item.name}</b><small>{item.type === 'service' ? 'Service' : 'Product'} · {formatMoney(item.priceNaira)} · {item.location}</small><small className="seller-catalogue-status">{item.status || 'published'}</small></div>
            <div className="seller-catalogue-row-actions"><button type="button" onClick={() => editItem(item)} disabled={!subscriptionActive}><span className="sr-only">Edit </span>Edit</button><button type="button" onClick={() => removeCatalogueItem(item)} disabled={working === item.id}><Trash2 size={13}/><span className="sr-only">Remove </span>Remove</button></div>
          </article>)}
        </div>
      </div> : tab === 'updates' ? <div className="seller-feature-panel">
        <div className="seller-feature-heading"><div><span className="seller-kicker">YOUR BUSINESS VOICE</span><h3>Share news with customers</h3><p>Post launches, new arrivals, special offers, events, milestones or helpful updates. Your posts appear on the NaijaShelf community feed and your business profile.</p></div><span className="seller-feature-count">{updates.length} posts</span></div>
        <form className="seller-update-form" onSubmit={publishUpdate}>
          <label>What would you like customers to know?
            <textarea rows="4" maxLength="500" value={postText} onChange={event => setPostText(event.target.value)} placeholder="Write a caption about your product, service, offer or event…"/>
            <small>{postText.length}/500 characters · A photo can be published with or without a caption</small>
          </label>
          {postImagePreview && <div className="seller-update-image-preview">
            <img src={postImagePreview} alt="Selected post preview"/>
            <button type="button" onClick={() => setPostImageFile(null)} aria-label="Remove selected photo"><Trash2 size={14}/> Remove photo</button>
          </div>}
          <div className="seller-update-controls">
            <label className="seller-update-photo-picker"><ImagePlus size={15}/> Add photo
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setPostImageFile(event.target.files?.[0] || null)}/>
            </label>
            <select value={postType} onChange={event => setPostType(event.target.value)}><option value="update">Business update</option><option value="offer">Special offer</option><option value="event">Event</option></select>
            <button type="submit" disabled={working === 'post'}><Megaphone size={14}/>{working === 'post' ? (postImageFile ? 'Uploading & publishing…' : 'Publishing…') : 'Publish post'}</button>
          </div>
        </form>
        <div className="seller-catalogue-manage"><h4>Your published updates</h4>
          {!updates.length ? <p className="seller-muted">You have not shared an update yet. Your first post can introduce your business to customers.</p> : updates.map(item => <article className="seller-update-row" key={item.id}><div><b>{item.type === 'offer' ? 'Special offer' : item.type === 'event' ? 'Event' : 'Business update'}</b>{item.imageUrl && <img className="seller-update-row-image" src={item.imageUrl} alt="Published post"/>}<p>{item.text}</p><small>{item.createdAt?.toDate?.().toLocaleDateString() || 'Published recently'} · {item.status}</small></div><button type="button" onClick={() => removeUpdate(item)} disabled={working === item.id}><Trash2 size={14}/> Remove</button></article>)}
        </div>
      </div> : <div className="seller-feature-panel">
        <div className="seller-feature-heading"><div><span className="seller-kicker">CUSTOMER REQUESTS</span><h3>Booking & enquiry management</h3><p>Review incoming requests, contact customers using the number they shared and keep each request status up to date.</p></div><span className="seller-feature-count">{bookingRequests.filter(item => item.status === 'pending').length} pending</span></div>
        {!bookingRequests.length ? <p className="seller-muted">No booking requests yet. Customers can send a request from your public business profile.</p> : <div className="seller-booking-list">{bookingRequests.map(item => <article className="seller-booking-row" key={item.id}>
          <div className="seller-booking-main"><div><b>{item.customerName}</b><span>{item.requestType || 'enquiry'}{item.itemName ? ' · ' + item.itemName : ''}</span></div><span className={'seller-booking-status ' + item.status}>{item.status}</span></div>
          <p>{item.message || 'No extra details provided.'}</p>
          <div className="seller-booking-meta"><span>{item.requestedDate || 'Date flexible'}{item.requestedTime ? ' · ' + item.requestedTime : ''}</span><a href={'tel:' + String(item.customerPhone || '').replace(/[^\d+]/g, '')}>{item.customerPhone}</a></div>
          <div className="seller-booking-actions"><a href={'https://wa.me/' + String(item.customerPhone || '').replace(/\D/g, '').replace(/^0/, '234') + '?text=' + encodeURIComponent('Hello ' + item.customerName + ', this is ' + business.name + ' following up on your NaijaShelf request.')} target="_blank" rel="noopener noreferrer"><MessageCircle size={13}/> Message customer</a>
            {item.status === 'pending' && <><button type="button" onClick={() => changeBookingStatus(item, 'accepted')} disabled={working === item.id}>Accept request</button><button type="button" onClick={() => changeBookingStatus(item, 'declined')} disabled={working === item.id}>Decline</button></>}
            {item.status === 'accepted' && <button type="button" onClick={() => changeBookingStatus(item, 'completed')} disabled={working === item.id}>Mark completed</button>}
          </div>
        </article>)}</div>}
        <p className="seller-feature-info"><ShieldCheck size={15}/><span>A booking request is not a confirmed appointment or paid order until you contact the customer and agree on the details. NaijaShelf does not collect payment for these requests.</span></p>
      </div>}
    </>}
  </section>;
}
