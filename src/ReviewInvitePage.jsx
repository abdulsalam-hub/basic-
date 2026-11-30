import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { ArrowLeft, BadgeCheck, ShieldCheck, Star, Store } from 'lucide-react';
import { auth, db } from './firebase.js';
import './review-invite.css';

export default function ReviewInvitePage({ token }) {
  const [business, setBusiness] = useState(null);
  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        if (!/^[a-f0-9]{48}$/i.test(token || '')) throw new Error('This review link is not valid.');
        const inviteSnapshot = await getDoc(doc(db, 'reviewInvitations', token));
        if (!inviteSnapshot.exists()) throw new Error('This review link has already been used, expired or is unavailable.');
        const inviteData = inviteSnapshot.data();
        if (inviteData.status !== 'open' || !inviteData.expiresAt?.toDate || inviteData.expiresAt.toDate() <= new Date()) {
          throw new Error('This review link has expired or has already been used.');
        }
        const businessSnapshot = await getDoc(doc(db, 'businesses', inviteData.businessId));
        if (!businessSnapshot.exists() || businessSnapshot.data().status !== 'approved') {
          throw new Error('This business listing is no longer available.');
        }
        if (active) {
          setInvite({ id: inviteSnapshot.id, ...inviteData });
          setBusiness({ id: businessSnapshot.id, ...businessSnapshot.data() });
        }
      } catch (err) {
        if (active) setError(err.message || 'This review link is unavailable.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [token]);

  async function submitReview(event) {
    event.preventDefault();
    const reviewerName = name.trim();
    const reviewComment = comment.trim();
    if (reviewerName.length < 2 || reviewerName.length > 60) {
      setError('Enter a name between 2 and 60 characters.');
      return;
    }
    if (reviewComment.length < 10 || reviewComment.length > 700) {
      setError('Your review must be between 10 and 700 characters.');
      return;
    }
    if (!invite || !business) return;

    setSending(true);
    setError('');
    try {
      const user = auth.currentUser || (await signInAnonymously(auth)).user;
      const batch = writeBatch(db);
      const reviewRef = doc(db, 'businesses', business.id, 'reviews', token);
      const invitationRef = doc(db, 'reviewInvitations', token);
      batch.set(reviewRef, {
        uid: user.uid,
        businessId: business.id,
        businessName: business.name,
        reviewerName,
        rating: Number(rating),
        comment: reviewComment,
        invitationId: token,
        reviewSource: 'seller_invitation',
        status: 'pending',
        createdAt: serverTimestamp()
      });
      batch.update(invitationRef, {
        status: 'used',
        usedAt: serverTimestamp(),
        reviewerUid: user.uid
      });
      await batch.commit();
      setSubmitted(true);
      setName('');
      setComment('');
    } catch (err) {
      console.error('Invited customer review failed:', err);
      setError(err.code === 'permission-denied'
        ? 'This link may already have been used or expired. Each review link can be submitted once.'
        : err.message || 'Could not submit your review. Please try again.');
    } finally {
      setSending(false);
    }
  }

  if (loading) return <main className="review-invite-state">Loading your review form…</main>;

  return <main className="review-invite-page">
    <header className="review-invite-header">
      <a href="/" className="review-invite-brand"><span><Store size={19}/></span><b>naija<span>shelf</span><i>.</i></b></a>
      <a className="review-invite-home" href="/"><ArrowLeft size={15}/> NaijaShelf home</a>
    </header>
    <section className="review-invite-card">
      {business ? <>
        <div className="review-invite-mark"><Star size={22}/></div>
        <span className="review-invite-kicker">YOUR EXPERIENCE MATTERS</span>
        <h1>How was your experience with <em>{business.name}</em>?</h1>
        <p className="review-invite-intro">The business invited you to share honest feedback about its product or service. Your review helps other customers make informed decisions.</p>
        <div className="review-invite-business"><div>{business.logoUrl ? <img src={business.logoUrl} alt=""/> : <Store size={20}/>}</div><span><b>{business.name}</b><small>{business.category || 'Local business'} · {business.location || business.city || 'Nigeria'}</small></span><BadgeCheck size={16}/></div>
        {submitted ? <div className="review-invite-success"><ShieldCheck size={25}/><b>Thank you for your feedback.</b><span>Your review has been received and will appear on the business profile after NaijaShelf moderation.</span><a href={'/business/' + encodeURIComponent(business.id)}>View business profile</a></div> : <form className="review-invite-form" onSubmit={submitReview}>
          <label>Your name<input required minLength="2" maxLength="60" value={name} onChange={event => setName(event.target.value)} placeholder="Enter your name"/></label>
          <fieldset><legend>Your rating</legend><div className="review-invite-stars" role="radiogroup" aria-label="Choose a rating">
            {[1,2,3,4,5].map(value=><button key={value} type="button" className={value <= rating ? 'selected' : ''} aria-label={value + ' star' + (value === 1 ? '' : 's')} aria-pressed={rating === value} onClick={()=>setRating(value)}><Star size={27} fill={value <= rating ? 'currentColor' : 'none'}/></button>)}
          </div><small>{['','Poor','Fair','Good','Very good','Excellent'][rating]}</small></fieldset>
          <label>Your review<textarea required minLength="10" maxLength="700" rows="5" value={comment} onChange={event => setComment(event.target.value)} placeholder="Tell us what went well and what could be better."/></label>
          {error && <p className="review-invite-error" role="alert">{error}</p>}
          <button className="review-invite-submit" disabled={sending}>{sending ? 'Submitting review…' : 'Submit my review'}</button>
          <small className="review-invite-note">No account is required. Each invitation can be used once. Reviews are moderated before publication. An invitation does not independently verify a purchase.</small>
        </form>}
      </> : <><div className="review-invite-mark"><ShieldCheck size={22}/></div><h1>Review link unavailable</h1><p>{error || 'This review invitation is no longer available.'}</p><a className="review-invite-submit review-invite-back" href="/">Back to NaijaShelf</a></>}
    </section>
    <footer className="review-invite-footer">NaijaShelf · Helping customers discover trusted local businesses.</footer>
  </main>;
}
