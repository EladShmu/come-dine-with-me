import { useState, useEffect } from 'react';
import {
  doc, setDoc, getDoc, updateDoc, arrayUnion, collection,
  getDocs, query, where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { GroupData, GroupType, GROUP_TYPE_LABELS, DEFAULT_RULES } from '../types';

function randomCode(len = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

interface Props {
  uid: string;
  username: string;
  initialInviteCode?: string;
  initialTab?: 'create' | 'join' | 'browse';
  onJoined: (groupId: string) => void;
  onBack?: () => void;
}

export default function GroupSetup({ uid, username, initialInviteCode, initialTab, onJoined, onBack }: Props) {
  const defaultTab = initialInviteCode ? 'join' : (initialTab ?? 'create');
  const [tab, setTab] = useState<'create' | 'join' | 'browse'>(defaultTab);

  // Create state
  const [name, setName] = useState('');
  const [type, setType] = useState<GroupType>('couples');
  const [units, setUnits] = useState(3);
  const [isOpen, setIsOpen] = useState(true);
  const [prize, setPrize] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const unitMultiplier = type === 'singles' ? 1 : type === 'couples' ? 2 : 3;
  const maxUnits = type === 'singles' ? 7 : type === 'couples' ? 5 : 3;
  const minUnits = 2;
  const totalParticipants = type === 'singles' ? units : units * unitMultiplier;

  function changeType(t: GroupType) {
    setType(t);
    const newMax = t === 'singles' ? 7 : t === 'couples' ? 5 : 3;
    setUnits(prev => Math.min(prev, newMax));
  }

  // Join state
  const [joinCode, setJoinCode] = useState(initialInviteCode ?? '');

  // Browse state
  const [openGroups, setOpenGroups] = useState<GroupData[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  useEffect(() => {
    if (tab !== 'browse') return;
    setBrowseLoading(true);
    getDocs(query(collection(db, 'groups'), where('isOpen', '==', true), where('isLocked', '==', false))).then(snap => {
      const groups = snap.docs.map(d => d.data() as GroupData).filter(g => !g.members.includes(uid));
      setOpenGroups(groups);
      setBrowseLoading(false);
    });
  }, [tab, uid]);

  async function handleCreate() {
    if (!name.trim()) return;
    setLoading(true);
    setError('');
    try {
      const inviteCode = randomCode();
      const groupRef = doc(collection(db, 'groups'));
      const groupId = groupRef.id;
      const groupData: GroupData = {
        id: groupId,
        name: name.trim(),
        nameLower: name.trim().toLowerCase(),
        type,
        maxParticipants: totalParticipants,
        createdBy: uid,
        createdAt: Date.now(),
        isOpen,
        isLocked: false,
        status: 'forming',
        members: [uid],
        memberNames: { [uid]: username },
        hostingOrder: [],
        rules: [...DEFAULT_RULES],
        prize: prize.trim(),
        inviteCode,
        resultsRevealed: false,
        revealIndex: -1,
      };
      await setDoc(groupRef, groupData);
      await updateDoc(doc(db, 'users', uid), { groups: arrayUnion(groupId) });
      onJoined(groupId);
    } catch {
      setError('שגיאה ביצירת הקבוצה. נסה שוב.');
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin() {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setLoading(true);
    setError('');
    try {
      const q = query(collection(db, 'groups'), where('inviteCode', '==', code));
      const snap = await getDocs(q);
      if (snap.empty) { setError('קוד לא נמצא. בדוק שוב.'); setLoading(false); return; }
      const groupDoc = snap.docs[0];
      const group = groupDoc.data() as GroupData;
      if (group.isLocked) { setError('הקבוצה נעולה ולא מקבלת חברים חדשים.'); setLoading(false); return; }
      if (group.members.includes(uid)) { onJoined(group.id); return; }
      if (group.members.length >= group.maxParticipants) { setError('הקבוצה מלאה.'); setLoading(false); return; }
      if (group.isOpen) {
        await updateDoc(doc(db, 'groups', group.id), { members: arrayUnion(uid), [`memberNames.${uid}`]: username });
        await updateDoc(doc(db, 'users', uid), { groups: arrayUnion(group.id) });
        onJoined(group.id);
      } else {
        await updateDoc(doc(db, 'groups', group.id), { joinRequests: arrayUnion(uid) });
        setError('בקשת ההצטרפות נשלחה. המנהל יאשר אותה.');
      }
    } catch {
      setError('שגיאה. נסה שוב.');
    } finally {
      setLoading(false);
    }
  }

  async function handleJoinOpen(group: GroupData) {
    setJoiningId(group.id);
    setError('');
    try {
      if (group.members.length >= group.maxParticipants) { setError('הקבוצה מלאה.'); setJoiningId(null); return; }
      await updateDoc(doc(db, 'groups', group.id), { members: arrayUnion(uid), [`memberNames.${uid}`]: username });
      await updateDoc(doc(db, 'users', uid), { groups: arrayUnion(group.id) });
      onJoined(group.id);
    } catch {
      setError('שגיאה. נסה שוב.');
      setJoiningId(null);
    }
  }

  void getDoc; // suppress unused import warning

  const typeOptions: { type: GroupType; emoji: string; label: string; limit: string }[] = [
    { type: 'singles', emoji: '🧑', label: 'יחידים', limit: 'עד 7' },
    { type: 'couples', emoji: '👫', label: 'זוגות', limit: 'עד 5 זוגות' },
    { type: 'triples', emoji: '👨‍👩‍👧', label: 'שלשות', limit: 'עד 3 שלשות' },
  ];

  const TYPE_LABELS: Record<GroupType, string> = { singles: 'יחידים', couples: 'זוגות', triples: 'שלשות' };

  return (
    <div className="setup-page">
      <div className="setup-card">
        <div style={{ textAlign: 'center', fontSize: '2.5rem' }}>🍽️</div>
        <h2>הצטרף לארוחות</h2>

        <div className="setup-tabs">
          <button className={tab === 'create' ? 'active' : ''} onClick={() => { setTab('create'); setError(''); }}>
            ➕ צור
          </button>
          <button className={tab === 'join' ? 'active' : ''} onClick={() => { setTab('join'); setError(''); }}>
            🔑 קוד
          </button>
          <button className={tab === 'browse' ? 'active' : ''} onClick={() => { setTab('browse'); setError(''); }}>
            🔍 גלה
          </button>
        </div>

        {/* ── Create ── */}
        {tab === 'create' && (
          <>
            <div className="form-group">
              <label className="form-label">שם הקבוצה</label>
              <input
                className="form-input"
                type="text"
                placeholder='למשל: "ארוחות שישי" 🍷'
                value={name}
                onChange={e => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-group">
              <label className="form-label">סוג המשחק</label>
              <div className="type-grid">
                {typeOptions.map(opt => (
                  <button
                    key={opt.type}
                    className={`type-btn ${type === opt.type ? 'selected' : ''}`}
                    onClick={() => changeType(opt.type)}
                  >
                    <span className="type-emoji">{opt.emoji}</span>
                    {GROUP_TYPE_LABELS[opt.type]}
                    <div className="type-limit">{opt.limit}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">
                {type === 'singles' ? 'כמה משתתפים?' : type === 'couples' ? 'כמה זוגות?' : 'כמה שלשות?'}
                <span style={{ color: 'var(--text2)', fontWeight: 400, marginRight: '0.5rem' }}>
                  ({type !== 'singles' ? `${units} ${type === 'couples' ? 'זוגות' : 'שלשות'} = ` : ''}{totalParticipants} אנשים)
                </span>
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', justifyContent: 'center', marginTop: '0.25rem' }}>
                <button className="cal-nav-btn" onClick={() => setUnits(u => Math.max(minUnits, u - 1))} disabled={units <= minUnits} style={{ fontSize: '1.2rem', padding: '0.3rem 0.8rem' }}>−</button>
                <span style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--gold)', minWidth: '2rem', textAlign: 'center' }}>{units}</span>
                <button className="cal-nav-btn" onClick={() => setUnits(u => Math.min(maxUnits, u + 1))} disabled={units >= maxUnits} style={{ fontSize: '1.2rem', padding: '0.3rem 0.8rem' }}>+</button>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">פרס לזוכה (אופציונלי)</label>
              <input className="form-input" type="text" placeholder='למשל: "ארוחת ערב בחוץ" 🏆' value={prize} onChange={e => setPrize(e.target.value)} />
            </div>

            <div className="toggle-row">
              <label>קבוצה פתוחה (ניתן להצטרף עם קישור)</label>
              <label className="toggle-switch">
                <input type="checkbox" checked={isOpen} onChange={e => setIsOpen(e.target.checked)} />
                <span className="toggle-slider" />
              </label>
            </div>

            {error && <p className="auth-error">{error}</p>}
            <button className="btn-primary" onClick={handleCreate} disabled={!name.trim() || loading}>
              {loading ? '...' : 'צור קבוצה ←'}
            </button>
          </>
        )}

        {/* ── Join by code ── */}
        {tab === 'join' && (
          <>
            <div className="form-group">
              <label className="form-label">קוד הצטרפות</label>
              <input
                className="form-input join-code-input"
                type="text"
                placeholder="XXXXXX"
                value={joinCode}
                onChange={e => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                autoFocus={!initialInviteCode}
              />
            </div>
            {error && <p className="auth-error">{error}</p>}
            <button className="btn-primary" onClick={handleJoin} disabled={joinCode.trim().length < 4 || loading}>
              {loading ? '...' : 'הצטרף ←'}
            </button>
          </>
        )}

        {/* ── Browse open groups ── */}
        {tab === 'browse' && (
          <>
            {browseLoading ? (
              <p className="info-text" style={{ textAlign: 'center' }}>טוען קבוצות...</p>
            ) : openGroups.length === 0 ? (
              <p className="empty-hint">אין קבוצות פתוחות כרגע.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {openGroups.map(g => (
                  <div key={g.id} className="card" style={{ padding: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.3rem' }}>
                      <div style={{ fontWeight: 700 }}>{g.name}</div>
                      <span className="chip" style={{ fontSize: '0.72rem' }}>{TYPE_LABELS[g.type]}</span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text2)', marginBottom: '0.5rem' }}>
                      {g.members.length} / {g.maxParticipants} משתתפים
                    </div>
                    <button
                      className="btn-primary"
                      style={{ padding: '0.35rem 0.8rem', fontSize: '0.85rem' }}
                      onClick={() => handleJoinOpen(g)}
                      disabled={joiningId === g.id || g.members.length >= g.maxParticipants}
                    >
                      {joiningId === g.id ? '...' : g.members.length >= g.maxParticipants ? 'מלאה' : 'הצטרף ←'}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {error && <p className="auth-error">{error}</p>}
          </>
        )}

        {onBack && (
          <button className="btn-secondary" onClick={onBack}>← חזור</button>
        )}
      </div>
    </div>
  );
}
