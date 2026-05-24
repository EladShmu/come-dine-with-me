import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DietaryTag, DIETARY_LABELS, ALL_DIETARY_TAGS, AVATAR_EMOJIS } from '../types';

interface Props {
  uid: string;
  username: string;
  onDone: () => void;
}

export default function ProfileSetupPage({ uid, username, onDone }: Props) {
  const [avatar, setAvatar] = useState<string>('');
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [foodNotes, setFoodNotes] = useState('');
  const [dietary, setDietary] = useState<Set<DietaryTag>>(new Set(['everything']));
  const [saving, setSaving] = useState(false);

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
    if (!avatar) return;
    setSaving(true);
    await updateDoc(doc(db, 'users', uid), {
      avatar,
      nickname: nickname.trim() || username,
      bio: bio.trim(),
      foodNotes: foodNotes.trim(),
      dietary: [...dietary],
      usernameLower: username.toLowerCase(),
    });
    setSaving(false);
    onDone();
  }

  return (
    <div className="setup-page">
      <div className="setup-card" style={{ maxWidth: 480 }}>
        <div style={{ textAlign: 'center', marginBottom: '0.25rem' }}>
          <div style={{ fontSize: '2.2rem' }}>🍽️</div>
          <h2 style={{ marginBottom: '0.1rem' }}>ברוך הבא, {username}!</h2>
          <p style={{ color: 'var(--text2)', fontSize: '0.85rem' }}>בוא נגדיר את הפרופיל שלך</p>
        </div>

        {/* Avatar picker */}
        <div className="setup-section-title">בחר אווטאר</div>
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
        {avatar && (
          <div style={{ textAlign: 'center', marginTop: '0.5rem', fontSize: '2.5rem' }}>{avatar}</div>
        )}

        {/* Nickname */}
        <div className="setup-section-title" style={{ marginTop: '1rem' }}>כינוי (השם שיופיע בקבוצה)</div>
        <input
          className="form-input"
          placeholder={`למשל: ${username.split('0')[0] || username} (ברירת מחדל: שם המשתמש)`}
          value={nickname}
          onChange={e => setNickname(e.target.value)}
          maxLength={20}
        />

        {/* Bio */}
        <div className="setup-section-title" style={{ marginTop: '1rem' }}>כמה מילים עליי</div>
        <textarea
          className="form-input"
          placeholder="כמה מילים עליי..."
          value={bio}
          onChange={e => setBio(e.target.value)}
          rows={2}
        />

        {/* Food notes */}
        <div className="setup-section-title" style={{ marginTop: '0.75rem' }}>הגבלות / העדפות אוכל</div>
        <textarea
          className="form-input"
          placeholder="מה אני לא אוכל, ואם זה מפריע לי או לא..."
          value={foodNotes}
          onChange={e => setFoodNotes(e.target.value)}
          rows={2}
        />
        <p style={{ fontSize: '0.78rem', color: 'var(--text2)', margin: '0.2rem 0 0' }}>
          יוצג בקבוצה שלך כדי שחברים ידעו.
        </p>

        {/* Dietary */}
        <div className="setup-section-title" style={{ marginTop: '0.75rem' }}>סימון מהיר</div>
        <div className="dietary-grid">
          {ALL_DIETARY_TAGS.map(tag => {
            const { emoji, label } = DIETARY_LABELS[tag];
            return (
              <button
                key={tag}
                className={`dietary-btn${dietary.has(tag) ? ' selected' : ''}`}
                onClick={() => toggleDietary(tag)}
              >
                <span className="dietary-emoji">{emoji}</span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <button
          className="btn-primary"
          style={{ marginTop: '1.25rem', width: '100%' }}
          onClick={handleSave}
          disabled={!avatar || saving}
        >
          {saving ? '...' : 'המשך לאפליקציה ←'}
        </button>
        {!avatar && (
          <p style={{ fontSize: '0.78rem', color: 'var(--text2)', textAlign: 'center', marginTop: '0.4rem' }}>
            בחר אווטאר כדי להמשיך
          </p>
        )}
      </div>
    </div>
  );
}
