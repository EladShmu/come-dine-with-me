import { useState, useEffect } from 'react';
import { doc, updateDoc, getDoc, arrayRemove, arrayUnion } from 'firebase/firestore';
import { db } from '../firebase';
import { UserData, DietaryTag, DIETARY_LABELS, ALL_DIETARY_TAGS, AVATAR_EMOJIS } from '../types';

function displayName(u: UserData) { return u.nickname || u.username; }

interface Props {
  uid: string;
  userData: UserData;
  onClose: () => void;
}

export default function ProfilePage({ uid, userData, onClose }: Props) {
  const [editMode, setEditMode] = useState(false);
  const [avatar, setAvatar] = useState(userData.avatar ?? '');
  const [nickname, setNickname] = useState(userData.nickname ?? '');
  const [bio, setBio] = useState(userData.bio ?? '');
  const [foodNotes, setFoodNotes] = useState(userData.foodNotes ?? '');
  const [dietary, setDietary] = useState<Set<DietaryTag>>(
    new Set((userData.dietary?.length ? userData.dietary : ['everything']) as DietaryTag[])
  );
  const [saving, setSaving] = useState(false);
  const [friendsData, setFriendsData] = useState<Record<string, UserData>>({});
  const [requestersData, setRequestersData] = useState<Record<string, UserData>>({});

  const friends = userData.friends ?? [];
  const friendRequests = userData.friendRequests ?? [];

  // Fetch friend profiles
  useEffect(() => {
    friends.forEach(async fuid => {
      if (friendsData[fuid]) return;
      const snap = await getDoc(doc(db, 'users', fuid));
      if (snap.exists()) setFriendsData(prev => ({ ...prev, [fuid]: snap.data() as UserData }));
    });
  }, [friends.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch requester profiles
  useEffect(() => {
    friendRequests.forEach(async ruid => {
      if (requestersData[ruid]) return;
      const snap = await getDoc(doc(db, 'users', ruid));
      if (snap.exists()) setRequestersData(prev => ({ ...prev, [ruid]: snap.data() as UserData }));
    });
  }, [friendRequests.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleDietary(tag: DietaryTag) {
    setDietary(prev => {
      const next = new Set(prev);
      if (tag === 'everything') return new Set<DietaryTag>(['everything']);
      next.delete('everything');
      if (next.has(tag)) { next.delete(tag); } else { next.add(tag); }
      if (next.size === 0) next.add('everything');
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    const trimmedNickname = nickname.trim() || userData.username;
    await updateDoc(doc(db, 'users', uid), {
      avatar,
      nickname: trimmedNickname,
      bio: bio.trim(),
      foodNotes: foodNotes.trim(),
      dietary: [...dietary],
    });
    // Update memberNames in all groups so the new display name propagates
    if (userData.groups?.length) {
      await Promise.all(userData.groups.map(gid =>
        updateDoc(doc(db, 'groups', gid), { [`memberNames.${uid}`]: trimmedNickname })
      ));
    }
    setSaving(false);
    setEditMode(false);
  }

  async function acceptRequest(requesterUid: string) {
    await updateDoc(doc(db, 'users', uid), {
      friends: arrayUnion(requesterUid),
      friendRequests: arrayRemove(requesterUid),
    });
    await updateDoc(doc(db, 'users', requesterUid), {
      friends: arrayUnion(uid),
    });
  }

  async function rejectRequest(requesterUid: string) {
    await updateDoc(doc(db, 'users', uid), {
      friendRequests: arrayRemove(requesterUid),
    });
  }

  const currentDietary = userData.dietary ?? [];

  return (
    <div className="profile-page">
      <button className="profile-back-btn" onClick={onClose}>→ חזור</button>

      {editMode ? (
        /* --- Edit mode --- */
        <div>
          <div className="setup-section-title">כינוי (השם שיופיע בקבוצות)</div>
          <input
            className="form-input"
            placeholder={userData.username}
            value={nickname}
            onChange={e => setNickname(e.target.value)}
            maxLength={20}
          />

          <div className="setup-section-title" style={{ marginTop: '0.75rem' }}>בחר אווטאר</div>
          <div className="avatar-picker-grid">
            {AVATAR_EMOJIS.map(emoji => (
              <button
                key={emoji}
                className={`avatar-picker-btn${avatar === emoji ? ' selected' : ''}`}
                onClick={() => setAvatar(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>

          <div className="setup-section-title" style={{ marginTop: '1rem' }}>כמה מילים עליי</div>
          <textarea className="form-input" value={bio} onChange={e => setBio(e.target.value)} rows={2} />

          <div className="setup-section-title" style={{ marginTop: '0.75rem' }}>העדפות אוכל</div>
          <textarea className="form-input" value={foodNotes} onChange={e => setFoodNotes(e.target.value)} rows={2}
            placeholder="מה אני לא אוכל, ואם זה מפריע לי או לא..." />

          <div className="setup-section-title" style={{ marginTop: '0.75rem' }}>סימון מהיר</div>
          <div className="dietary-grid">
            {ALL_DIETARY_TAGS.map(tag => {
              const { emoji, label } = DIETARY_LABELS[tag];
              return (
                <button key={tag} className={`dietary-btn${dietary.has(tag) ? ' selected' : ''}`} onClick={() => toggleDietary(tag)}>
                  <span className="dietary-emoji">{emoji}</span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="row" style={{ marginTop: '1rem' }}>
            <button className="btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? '...' : '💾 שמור'}
            </button>
            <button className="btn-secondary" onClick={() => setEditMode(false)}>ביטול</button>
          </div>
        </div>
      ) : (
        /* --- View mode --- */
        <>
          <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
            <div className="profile-page-avatar">
              {userData.avatar || userData.username[0].toUpperCase()}
            </div>
            <div className="profile-page-username">{displayName(userData)}</div>
            {userData.nickname && userData.nickname !== userData.username && (
              <div style={{ color: 'var(--text2)', fontSize: '0.8rem', marginTop: '0.15rem' }}>@{userData.username}</div>
            )}
            {userData.bio && <div className="profile-page-bio">{userData.bio}</div>}
            <button className="profile-edit-btn" onClick={() => setEditMode(true)}>✏️ ערוך פרופיל</button>
          </div>

          {userData.foodNotes && (
            <div className="card" style={{ marginBottom: '0.75rem' }}>
              <div className="card-title" style={{ marginBottom: '0.25rem' }}>🍴 העדפות אוכל</div>
              <p style={{ fontSize: '0.88rem', color: 'var(--text2)', margin: 0 }}>{userData.foodNotes}</p>
            </div>
          )}

          {currentDietary.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '1rem' }}>
              {currentDietary.map(tag => (
                <span key={tag} className="dietary-badge">
                  {DIETARY_LABELS[tag].emoji} {DIETARY_LABELS[tag].label}
                </span>
              ))}
            </div>
          )}

          {/* Friend requests */}
          {friendRequests.length > 0 && (
            <div style={{ marginBottom: '1rem' }}>
              <div className="section-title">בקשות חברות ({friendRequests.length})</div>
              {friendRequests.map(ruid => {
                const r = requestersData[ruid];
                return (
                  <div key={ruid} className="friend-row">
                    <div className="friend-avatar">{r?.avatar || r?.username[0]?.toUpperCase() || '?'}</div>
                    <span style={{ flex: 1, fontWeight: 600 }}>{r ? displayName(r) : ruid}</span>
                    <button className="btn-sm-green" onClick={() => acceptRequest(ruid)}>קבל</button>
                    <button className="btn-sm-red" onClick={() => rejectRequest(ruid)}>דחה</button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Friends list */}
          <div className="section-title">החברים שלי ({friends.length})</div>
          {friends.length === 0 ? (
            <p className="empty-hint">עדיין אין חברים. חפש משתמשים בדף החיפוש.</p>
          ) : friends.map(fuid => {
            const f = friendsData[fuid];
            return (
              <div key={fuid} className="friend-row">
                <div className="friend-avatar">{f?.avatar || f?.username[0]?.toUpperCase() || '?'}</div>
                <span style={{ fontWeight: 600 }}>{f ? displayName(f) : fuid}</span>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
