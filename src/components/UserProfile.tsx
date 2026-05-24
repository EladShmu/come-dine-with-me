import { useState, useEffect } from 'react';
import { doc, getDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../firebase';
import { UserData, DIETARY_LABELS } from '../types';

interface Props {
  targetUid: string;
  myUid: string;
  myFriends: string[];
  mySentRequests: string[];  // target UIDs whose friendRequests include myUid
  onBack: () => void;
  onRequestSent: () => void;
}

export default function UserProfile({ targetUid, myUid, myFriends, mySentRequests, onBack, onRequestSent }: Props) {
  const [profile, setProfile] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    getDoc(doc(db, 'users', targetUid)).then(snap => {
      if (snap.exists()) setProfile(snap.data() as UserData);
      setLoading(false);
    });
  }, [targetUid]);

  const isFriend = myFriends.includes(targetUid);
  const requestSent = mySentRequests.includes(targetUid);

  async function sendFriendRequest() {
    setSending(true);
    await updateDoc(doc(db, 'users', targetUid), {
      friendRequests: arrayUnion(myUid),
    });
    setSending(false);
    onRequestSent();
  }

  if (loading) return <div className="empty-hint">טוען פרופיל...</div>;
  if (!profile) return <div className="empty-hint">פרופיל לא נמצא.</div>;

  const dietary = profile.dietary ?? [];

  return (
    <div className="profile-page">
      <button className="profile-back-btn" onClick={onBack}>→ חזור</button>

      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <div className="profile-page-avatar">{profile.avatar || profile.username[0].toUpperCase()}</div>
        <div className="profile-page-username">{profile.username}</div>
        {profile.bio && <div className="profile-page-bio">{profile.bio}</div>}
      </div>

      {profile.foodNotes && (
        <div className="card" style={{ marginBottom: '0.75rem' }}>
          <div className="card-title" style={{ marginBottom: '0.25rem' }}>🍴 העדפות אוכל</div>
          <p style={{ fontSize: '0.88rem', color: 'var(--text2)', margin: 0 }}>{profile.foodNotes}</p>
        </div>
      )}

      {dietary.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '1rem' }}>
          {dietary.map(tag => (
            <span key={tag} className="dietary-badge" title={DIETARY_LABELS[tag].label}>
              {DIETARY_LABELS[tag].emoji} {DIETARY_LABELS[tag].label}
            </span>
          ))}
        </div>
      )}

      {myUid !== targetUid && (
        <div style={{ textAlign: 'center' }}>
          {isFriend ? (
            <span className="dietary-badge" style={{ fontSize: '0.9rem', padding: '0.4rem 1rem' }}>✅ חברים</span>
          ) : requestSent ? (
            <span className="dietary-badge" style={{ fontSize: '0.9rem', padding: '0.4rem 1rem', opacity: 0.7 }}>⏳ בקשה נשלחה</span>
          ) : (
            <button className="btn-primary" style={{ maxWidth: 200 }} onClick={sendFriendRequest} disabled={sending}>
              {sending ? '...' : '👋 הוסף חבר'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
