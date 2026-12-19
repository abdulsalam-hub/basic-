import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { Heart, MessageCircle, Store, Sparkles, RefreshCw } from 'lucide-react';
import { db, auth } from './firebase.js';
import './community.css';

const dateLabel = value => {
  const date = value?.toDate?.() || (value ? new Date(value) : null);
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Recently';
};

let communityVisitorPromise;
async function getCommunityVisitor() {
  if (auth.currentUser) return auth.currentUser;
  if (!communityVisitorPromise) {
    communityVisitorPromise = signInAnonymously(auth)
      .then(result => result.user)
      .finally(() => { communityVisitorPromise = null; });
  }
  return communityVisitorPromise;
}

function UpdateCard({ item }) {
  const [likes, setLikes] = useState(0);
  const [liked, setLiked] = useState(false);
  const [liking, setLiking] = useState(false);
  const [uid, setUid] = useState(() => auth.currentUser?.uid || '');

  useEffect(() => onSnapshot(
    collection(db, 'businesses', item.businessId, 'updates', item.id, 'likes'),
    snapshot => setLikes(snapshot.size),
    error => console.warn('Could not load update reactions:', error)
  ), [item.businessId, item.id]);

  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      doc(db, 'businesses', item.businessId, 'updates', item.id, 'likes', uid),
      snapshot => setLiked(snapshot.exists()),
      error => console.warn('Could not load your reaction:', error)
    );
  }, [item.businessId, item.id, uid]);

  async function toggleLike() {
    if (liking) return;
    setLiking(true);
    try {
      const user = await getCommunityVisitor();
      setUid(user.uid);
      const likeRef = doc(db, 'businesses', item.businessId, 'updates', item.id, 'likes', user.uid);
      const existing = await getDoc(likeRef);
      if (existing.exists()) await deleteDoc(likeRef);
      else await setDoc(likeRef, { createdAt: serverTimestamp() });
    } catch (error) {
      console.error('Could not react to update:', error);
      alert('Your reaction could not be saved. Please try again.');
    } finally {
      setLiking(false);
    }
  }

  return <article className="ns-update-card">
    <div className="ns-update-top">
      <span className="ns-update-avatar"><Store size={17}/></span>
      <div className="ns-update-business"><a href={'/business/' + encodeURIComponent(item.businessId) + '?from=community'}>{item.businessName || 'NaijaShelf business'}</a><small>{dateLabel(item.createdAt)} · {item.type === 'offer' ? 'Special offer' : item.type === 'event' ? 'Event' : 'Business update'}</small></div>
      <span className="ns-update-pill">{item.type === 'offer' ? 'Offer' : item.type === 'event' ? 'Event' : 'Update'}</span>
    </div>
    {item.imageUrl && <img className="ns-update-media" src={item.imageUrl} alt={item.businessName ? 'Photo shared by ' + item.businessName : 'Business update photo'} loading="lazy" decoding="async"/>}
    {item.text && <p className="ns-update-text">{item.text}</p>}
    <div className="ns-update-footer">
      <button type="button" className={liked ? 'ns-update-like liked' : 'ns-update-like'} onClick={toggleLike} disabled={liking} aria-label={liked ? 'Unlike this update' : 'Like this update'}>
        <Heart size={16} fill={liked ? 'currentColor' : 'none'}/> {likes} {likes === 1 ? 'like' : 'likes'}
      </button>
      <a href={'/business/' + encodeURIComponent(item.businessId) + '?from=community'}>Visit business <MessageCircle size={14}/></a>
    </div>
  </article>;
}

export function CommunityFeed({ businesses = [], businessesLoading = false }) {
  const [items, setItems] = useState([]);
  const [followingIds, setFollowingIds] = useState([]);
  const [feedMode, setFeedMode] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [followError, setFollowError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadCommunityFeed() {
      if (businessesLoading) {
        setLoading(true);
        return;
      }
      if (!businesses.length) {
        setItems([]);
        setError('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      try {
        // Query each approved business's own updates collection. This uses the
        // same public rules as its storefront and avoids a collection-group query.
        const results = await Promise.all(businesses.map(async business => {
          const snapshot = await getDocs(query(
            collection(db, 'businesses', business.id, 'updates'),
            where('status', '==', 'published'),
            limit(20)
          ));
          return snapshot.docs.map(post => ({
            id: post.id,
            ...post.data(),
            businessId: business.id,
            businessName: post.data().businessName || business.name
          }));
        }));

        const rows = results.flat()
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        if (active) {
          setItems(rows);
          setError('');
        }
      } catch (feedError) {
        console.error('Community feed failed:', feedError);
        if (active) {
          setError(feedError.code === 'permission-denied'
            ? 'Public business updates are blocked by Firestore Rules. Publish the latest NaijaShelf rules and reload.'
            : 'The community feed could not load. Please check your connection and try again.');
        }
      } finally {
        if (active && !businessesLoading) setLoading(false);
      }
    }

    loadCommunityFeed();
    return () => { active = false; };
  }, [businesses, businessesLoading, refreshKey]);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    async function watchFollows() {
      try {
        const user = await getCommunityVisitor();
        if (!active) return;
        unsubscribe = onSnapshot(
          collection(db, 'customerFollows', user.uid, 'businesses'),
          snapshot => {
            setFollowingIds(snapshot.docs.map(item => item.id));
            setFollowError('');
          },
          err => {
            console.warn('Could not load the private following list:', err);
            setFollowError('Your following list is temporarily unavailable.');
          }
        );
      } catch (err) {
        console.warn('Could not initialise the following list:', err);
        if (active) setFollowError('Sign-in is needed to load followed businesses.');
      }
    }

    watchFollows();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const visibleItems = feedMode === 'following'
    ? items.filter(item => followingIds.includes(item.businessId))
    : items;

  return <section id="community" className="ns-community section" aria-labelledby="ns-community-title">
    <div className="ns-community-heading">
      <div><div className="eyebrow"><span className="eyebrow-line"/> THE NAIJASHELF COMMUNITY</div><h2 id="ns-community-title">Good things are <em>happening.</em></h2><p className="section-sub">Discover updates, launches, offers and events from local businesses. Like what you see? Connect with the people behind it.</p></div>
      <div className="ns-community-header-actions">
        <span className="ns-community-mark"><Sparkles size={18}/> Local stories, real businesses</span>
        <button type="button" className="ns-community-refresh" onClick={() => setRefreshKey(Date.now())} disabled={loading} aria-label="Refresh community posts">
          <RefreshCw size={14}/> {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
    </div>
    {loading && <p className="ns-community-empty">Loading business updates…</p>}
    {error && <p className="ns-community-empty">{error}</p>}
    {!loading && !error && (items.length > 0 || followingIds.length > 0) && <div className="ns-community-tabs" role="group" aria-label="Choose business updates">
      <button type="button" className={feedMode === 'all' ? 'active' : ''} onClick={() => setFeedMode('all')} aria-pressed={feedMode === 'all'}>All updates <span>{items.length}</span></button>
      <button type="button" className={feedMode === 'following' ? 'active' : ''} onClick={() => setFeedMode('following')} aria-pressed={feedMode === 'following'}>Following <span>{followingIds.length}</span></button>
    </div>}
    {!loading && !error && !items.length && !followingIds.length && <div className="ns-community-empty"><b>The community is just getting started.</b><span>Business updates, new offers and local events will appear here as sellers begin sharing.</span></div>}
    {!loading && !error && visibleItems.length > 0 && <div className="ns-community-grid">{visibleItems.slice(0, 6).map(item => <UpdateCard key={item.id} item={item}/>)}</div>}
    {!loading && !error && !visibleItems.length && feedMode === 'following' && <div className="ns-community-empty"><b>{followingIds.length ? 'No recent updates from businesses you follow' : 'You are not following any businesses yet'}</b><span>{followingIds.length ? 'The businesses you follow have not shared a recent update. Check back soon.' : 'Explore a business profile and choose “Follow updates” to build your personal feed.'}</span></div>}
    {followError && <p className="ns-community-follow-note" role="status">{followError}</p>}
  </section>;
}

export function BusinessUpdates({ business }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(
    query(collection(db, 'businesses', business.id, 'updates'), where('status', '==', 'published'), limit(20)),
    snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setItems(rows);
      setLoading(false);
    },
    error => { console.warn('Business updates unavailable:', error); setLoading(false); }
  ), [business.id]);

  if (loading) return null;
  return <article id="updates" className="profile-panel ns-business-updates">
    <span className="profile-kicker">FROM THE BUSINESS</span><h2>Latest updates</h2>
    {items.length
      ? <div className="ns-business-updates-list">{items.map(item => <UpdateCard key={item.id} item={item}/>)}</div>
      : <div className="ns-update-empty"><b>No updates yet</b><span>This business has not shared an update yet. Follow it to keep up with future posts, then check back here when it shares something new.</span></div>}
  </article>;
}
