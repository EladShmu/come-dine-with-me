import { useState, useRef } from 'react';
import { doc, updateDoc, arrayRemove, arrayUnion, deleteField } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData, EventData, UserData, GROUP_TYPE_LABELS, DIETARY_LABELS, UNIT_COLORS, getUnitChunks } from '../../types';

function compressImageToBase64(file: File, size = 120): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      const min = Math.min(img.width, img.height);
      const sx = (img.width - min) / 2;
      const sy = (img.height - min) / 2;
      ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = reject;
    img.src = url;
  });
}

interface Props {
  groupData: GroupData;
  events: EventData[];
  memberDataMap: Record<string, UserData>;
  myUid: string;
}

function initials(name: string) { return name[0]?.toUpperCase() ?? '?'; }
function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}/${m}/${y}`;
}

function DietaryBadges({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <span style={{ display: 'flex', gap: '0.15rem', flexWrap: 'wrap' }}>
      {tags.map(tag => (
        <span key={tag} className="dietary-badge-sm" title={DIETARY_LABELS[tag as keyof typeof DIETARY_LABELS]?.label ?? tag}>
          {DIETARY_LABELS[tag as keyof typeof DIETARY_LABELS]?.emoji ?? ''}
        </span>
      ))}
    </span>
  );
}

export default function OverviewTab({ groupData, events, memberDataMap, myUid }: Props) {
  const hasLottery = groupData.hostingOrder.length > 0;
  const unitMultiplier = groupData.type === 'singles' ? 1 : groupData.type === 'couples' ? 2 : 3;
  const unitWord = groupData.type === 'couples' ? 'זוג' : 'שלשה';
  const seenLottery = groupData.seenLottery ?? [];
  const hasSeenLottery = seenLottery.includes(myUid);

  const units = getUnitChunks(groupData);
  const assignedMembers = new Set(units.flat());
  const unassignedMembers = groupData.members.filter(uid => !assignedMembers.has(uid));
  const myUnit = units.find(u => u.includes(myUid)) ?? null;
  const myUnitIndex = myUnit ? units.findIndex(u => u.includes(myUid)) : -1;

  const inviteUrl = `${window.location.origin}?join=${groupData.inviteCode}`;

  const [showDetails, setShowDetails] = useState(false);
  const [selfPartnerSelect, setSelfPartnerSelect] = useState<string[]>([]);
  const [unitNameInput, setUnitNameInput] = useState('');
  const [editingUnitName, setEditingUnitName] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Watch-lottery animation state (for members who haven't seen it)
  const [revealStep, setRevealStep] = useState<number | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);

  const hostingOrderWithNames = groupData.hostingOrder.map((uid, i) => ({
    uid,
    name: groupData.memberNames[uid] ?? uid,
    index: i,
    event: events[i],
    unit: units.find(u => u[0] === uid) ?? [uid],
  }));
  const allRevealed = revealStep !== null && revealStep >= hostingOrderWithNames.length;
  const isRevealDone = revealStep !== null && revealStep > hostingOrderWithNames.length;
  const currentRevealEntry = revealStep !== null && revealStep > 0
    ? hostingOrderWithNames[revealStep - 1]
    : null;

  function unitDisplayName(unit: string[]): string {
    return groupData.unitNames?.[unit[0]] || unit.map(u => groupData.memberNames[u] ?? u).join(' + ');
  }
  function unitPhotoUrl(unit: string[]): string | null {
    return groupData.unitPhotos?.[unit[0]] ?? null;
  }
  function unitEmojiAvatar(unit: string[]): string {
    return memberDataMap[unit[0]]?.avatar ?? '';
  }

  async function copyInvite() {
    await navigator.clipboard.writeText(inviteUrl);
    alert('הקישור הועתק!');
  }

  async function handleSelfPair() {
    if (selfPartnerSelect.length !== unitMultiplier - 1) return;
    const newUnit = [myUid, ...selfPartnerSelect];
    const updates: Record<string, unknown> = { units: [...units, newUnit].flat() };
    if (unitNameInput.trim()) updates[`unitNames.${myUid}`] = unitNameInput.trim();
    try {
      await updateDoc(doc(db, 'groups', groupData.id), updates);
    } catch (e) {
      alert('שגיאה בשמירה: ' + String(e));
    }
    setSelfPartnerSelect([]);
    setUnitNameInput('');
  }

  async function handleSplitUnit() {
    if (!myUnit) return;
    if (!window.confirm(`לפרק את ה${unitWord}?`)) return;
    const newUnits = units.filter((_, i) => i !== myUnitIndex);
    const updates: Record<string, unknown> = { units: newUnits.flat() };
    if (groupData.unitNames?.[myUnit[0]]) updates[`unitNames.${myUnit[0]}`] = deleteField();
    if (groupData.unitPhotos?.[myUnit[0]]) updates[`unitPhotos.${myUnit[0]}`] = deleteField();
    await updateDoc(doc(db, 'groups', groupData.id), updates);
  }

  async function handleSaveUnitName() {
    if (!myUnit) return;
    const trimmed = unitNameInput.trim();
    await updateDoc(doc(db, 'groups', groupData.id), {
      [`unitNames.${myUnit[0]}`]: trimmed || deleteField(),
    });
    setEditingUnitName(false);
  }

  async function handleUploadPhoto(file: File) {
    if (!myUnit) return;
    setUploadingPhoto(true);
    try {
      const base64 = await compressImageToBase64(file);
      await updateDoc(doc(db, 'groups', groupData.id), { [`unitPhotos.${myUnit[0]}`]: base64 });
    } catch (e) {
      alert('שגיאה בהעלאת תמונה: ' + String(e));
    } finally {
      setUploadingPhoto(false);
    }
  }

  function revealNext() {
    if (isAnimating || revealStep === null || allRevealed) return;
    setIsAnimating(true);
    setTimeout(() => {
      setRevealStep(prev => (prev ?? 0) + 1);
      setIsAnimating(false);
    }, 900);
  }

  async function finishReveal() {
    await updateDoc(doc(db, 'groups', groupData.id), { seenLottery: arrayUnion(myUid) });
    setRevealStep(prev => (prev ?? 0) + 1);
  }

  const isCouplesOrTriples = groupData.type !== 'singles';
  const allPaired = !isCouplesOrTriples || (units.length > 0 && units.flat().length === groupData.members.length);
  const hasFirstDate = events.some(e => e.confirmedDate);
  const allMenus = events.length > 0 && events.every(e => e.menu && e.menu.length > 0);
  const allRated = events.length > 0 && events.every(e => Object.keys(e.ratings).length > 0);

  const flowSteps = [
    { label: 'הקמת הקבוצה', done: true },
    ...(isCouplesOrTriples ? [{ label: `צמידה ל${unitWord}ות`, done: allPaired }] : []),
    { label: 'הגרלת סדר האירוחים', done: hasLottery },
    { label: 'קביעת תאריכים', done: hasFirstDate },
    { label: 'העלאת תפריטים', done: allMenus },
    { label: 'דירוג ארוחות', done: allRated },
    { label: 'חשיפת תוצאות', done: !!groupData.resultsRevealed },
  ];
  const activeStepIdx = (() => {
    const idx = flowSteps.findIndex(s => !s.done);
    return idx === -1 ? flowSteps.length - 1 : idx;
  })();

  return (
    <div>
      {/* Hidden photo input — top-level so always available */}
      <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) handleUploadPhoto(f); e.target.value = ''; }} />

      {/* Flow status card */}
      <div className="card flow-card">
        <div className="card-title" style={{ marginBottom: '0.5rem' }}>שלבי המשחק</div>
        {flowSteps.map((step, i) => (
          <div key={i} className={`flow-step ${step.done ? 'done' : i === activeStepIdx ? 'active' : 'pending'}`}>
            <span className="flow-step-icon">{step.done ? '✅' : i === activeStepIdx ? '▶' : '○'}</span>
            <span className="flow-step-label">{step.label}</span>
          </div>
        ))}
      </div>

      {/* Group info + invite — collapsible */}
      <div className="card">
        <div className="collapsible-header" onClick={() => setShowDetails(v => !v)}>
          <span className="collapsible-title">פרטי הקבוצה והזמן חברים</span>
          <span className={`collapsible-chevron${showDetails ? ' open' : ''}`}>▼</span>
        </div>
        {showDetails && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
              <span style={{ color: 'var(--text2)' }}>סוג</span>
              <span>{GROUP_TYPE_LABELS[groupData.type]}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
              <span style={{ color: 'var(--text2)' }}>חברים</span>
              <span>{groupData.members.length} / {groupData.maxParticipants}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
              <span style={{ color: 'var(--text2)' }}>סטטוס</span>
              <span className={`chip ${groupData.isLocked ? '' : 'green'}`}>
                {groupData.isLocked ? '🔒 נעולה' : '🔓 פתוחה'}
              </span>
            </div>
            {!groupData.isLocked && (
              <div style={{ marginTop: '0.4rem', borderTop: '1px solid var(--border)', paddingTop: '0.5rem' }}>
                <div className="invite-box">
                  <span className="invite-code">{groupData.inviteCode}</span>
                  <button className="copy-btn" onClick={copyInvite}>העתק קישור</button>
                </div>
                <div className="invite-link">{inviteUrl}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Self-pairing — all members (non-singles, forming) */}
      {groupData.type !== 'singles' && groupData.status === 'forming' && (
        <div className="card">
          <div className="card-title">
            {myUnit ? `ה${unitWord} שלי` : `הצטרף ל${unitWord}`}
          </div>

          {myUnit ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {/* Unit pair wrapper */}
              <div className="unit-pair-wrap">
                {unitPhotoUrl(myUnit) && (
                  <img src={unitPhotoUrl(myUnit)!} alt="" className="unit-photo-circle" />
                )}
                {groupData.unitNames?.[myUnit[0]] && (
                  <div className="unit-pair-name">{groupData.unitNames[myUnit[0]]}</div>
                )}
                <div className="unit-pair-members">
                  {myUnit.map((uid) => (
                    <div key={uid} className="unit-pair-member">
                      <div className="member-avatar" style={{ width: 44, height: 44, fontSize: '1.3rem' }}>
                        {memberDataMap[uid]?.avatar || initials(groupData.memberNames[uid] ?? uid)}
                      </div>
                      <span className="unit-pair-member-name">
                        {groupData.memberNames[uid] ?? uid}
                        {uid === myUid && <span style={{ color: 'var(--text2)', fontSize: '0.75rem' }}> (אני)</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <button className="btn-sm-outline" onClick={() => photoInputRef.current?.click()} disabled={uploadingPhoto} style={{ fontSize: '0.78rem' }}>
                {uploadingPhoto ? '...' : unitPhotoUrl(myUnit) ? '🔄 החלף תמונה' : '📸 העלה תמונה'}
              </button>

              {editingUnitName ? (
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input className="form-input" placeholder={`שם ה${unitWord} (לא חובה)`} value={unitNameInput} onChange={e => setUnitNameInput(e.target.value)} style={{ flex: 1 }} />
                  <button className="btn-sm-green" onClick={handleSaveUnitName}>שמור</button>
                  <button className="btn-sm-red" onClick={() => setEditingUnitName(false)}>ביטול</button>
                </div>
              ) : (
                <button className="btn-secondary" onClick={() => { setUnitNameInput(groupData.unitNames?.[myUnit[0]] ?? ''); setEditingUnitName(true); }} style={{ fontSize: '0.82rem' }}>
                  ✏️ {groupData.unitNames?.[myUnit[0]] ? 'שנה שם' : `הוסף שם ל${unitWord}`}
                </button>
              )}

              <button className="btn-sm-red" onClick={handleSplitUnit}>🔓 פרד מה{unitWord}</button>
            </div>
          ) : (
            <div>
              <p className="info-text" style={{ marginBottom: '0.5rem' }}>
                בחר {unitMultiplier - 1 === 1 ? 'שותף' : 'שותפים'} לצמידה ({selfPartnerSelect.length}/{unitMultiplier - 1}):
              </p>
              {unassignedMembers.filter(uid => uid !== myUid).length === 0 ? (
                <p className="info-text">כל החברים האחרים כבר בזוגות.</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
                  {unassignedMembers.filter(uid => uid !== myUid).map(uid => {
                    const name = groupData.memberNames[uid] ?? uid;
                    const sel = selfPartnerSelect.includes(uid);
                    return (
                      <button
                        key={uid}
                        className={`pairing-tile${sel ? ' selected' : ''}`}
                        onClick={() => setSelfPartnerSelect(prev => {
                          if (prev.includes(uid)) return prev.filter(u => u !== uid);
                          if (prev.length >= unitMultiplier - 1) return [uid];
                          return [...prev, uid];
                        })}
                      >
                        <div className="member-avatar" style={{ width: 28, height: 28, fontSize: '0.8rem' }}>
                          {memberDataMap[uid]?.avatar || initials(name)}
                        </div>
                        <span style={{ fontSize: '0.82rem' }}>{name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selfPartnerSelect.length === unitMultiplier - 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <input className="form-input" placeholder={`שם ה${unitWord} (לא חובה)`} value={unitNameInput} onChange={e => setUnitNameInput(e.target.value)} />
                  <button className="btn-gold" onClick={handleSelfPair}>✅ צור {unitWord}</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Watch lottery — for members who haven't seen it yet */}
      {hasLottery && !hasSeenLottery && revealStep === null && (
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.4rem' }}>🎲</div>
          <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>ההגרלה בוצעה!</div>
          <p className="info-text" style={{ marginBottom: '0.75rem' }}>לחץ לחשיפת סדר האירוחים</p>
          <button className="btn-gold" onClick={() => setRevealStep(0)}>
            🎲 חשוף את ההגרלה!
          </button>
        </div>
      )}

      {/* Lottery animation (member watch) */}
      {revealStep !== null && (
        <div className="card">
          <div className="card-title">🎲 הגרלת סדר האירוחים</div>

          {isRevealDone ? (
            <div style={{ textAlign: 'center', padding: '0.5rem 0' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '0.4rem' }}>🎉</div>
              <div style={{ fontWeight: 700, fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--gold)' }}>ההגרלה הסתיימה!</div>
              <div className="member-list" style={{ textAlign: 'right' }}>
                {hostingOrderWithNames.map(({ uid, name, index, event, unit }) => {
                  const dname = groupData.type !== 'singles' ? unitDisplayName(unit) : name;
                  const photo = groupData.type !== 'singles' ? unitPhotoUrl(unit) : null;
                  const emoji = groupData.type !== 'singles' ? unitEmojiAvatar(unit) : (memberDataMap[uid]?.avatar ?? '');
                  return (
                    <div key={uid} className="member-item">
                      <span className="member-order">#{index + 1}</span>
                      {photo ? <img src={photo} alt="" className="unit-photo-sm" /> : <div className="member-avatar">{emoji || initials(name)}</div>}
                      <span className="member-name">{dname}</span>
                      {event?.confirmedDate && <span className="chip green" style={{ fontSize: '0.72rem' }}>{formatDate(event.confirmedDate)}</span>}
                    </div>
                  );
                })}
              </div>
              <button className="btn-secondary" style={{ marginTop: '0.75rem' }} onClick={() => setRevealStep(null)}>סגור</button>
            </div>
          ) : allRevealed ? (
            // Show last person — wait for final press
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div className="lottery-dice">
                <div className="lottery-dice-order">#{currentRevealEntry!.index + 1}</div>
                {(groupData.type !== 'singles' ? unitPhotoUrl(currentRevealEntry!.unit) : null) ? (
                  <img src={unitPhotoUrl(currentRevealEntry!.unit)!} alt="" className="lottery-dice-photo" />
                ) : (
                  <div className="lottery-dice-avatar">
                    {(groupData.type !== 'singles' ? unitEmojiAvatar(currentRevealEntry!.unit) : memberDataMap[currentRevealEntry!.uid]?.avatar) || initials(currentRevealEntry!.name)}
                  </div>
                )}
                <div className="lottery-dice-name">
                  {groupData.type !== 'singles' ? unitDisplayName(currentRevealEntry!.unit) : currentRevealEntry!.name}
                </div>
              </div>
              <button className="btn-gold" onClick={finishReveal} style={{ width: '100%', fontSize: '1.05rem', padding: '0.7rem' }}>
                🎉 הצג את סדר האירוחים!
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div className={`lottery-dice${isAnimating ? ' is-rolling' : ''}`}>
                {currentRevealEntry && !isAnimating ? (
                  <>
                    <div className="lottery-dice-order">#{currentRevealEntry.index + 1}</div>
                    {(groupData.type !== 'singles' ? unitPhotoUrl(currentRevealEntry.unit) : null) ? (
                      <img src={unitPhotoUrl(currentRevealEntry.unit)!} alt="" className="lottery-dice-photo" />
                    ) : (
                      <div className="lottery-dice-avatar">
                        {(groupData.type !== 'singles' ? unitEmojiAvatar(currentRevealEntry.unit) : memberDataMap[currentRevealEntry.uid]?.avatar) || initials(currentRevealEntry.name)}
                      </div>
                    )}
                    <div className="lottery-dice-name">
                      {groupData.type !== 'singles' ? unitDisplayName(currentRevealEntry.unit) : currentRevealEntry.name}
                    </div>
                  </>
                ) : (
                  <div className="lottery-dice-mystery">🎲</div>
                )}
              </div>

              {revealStep > 1 && (
                <div style={{ width: '100%' }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginBottom: '0.3rem' }}>שהוגרלו עד כה:</div>
                  {hostingOrderWithNames.slice(0, revealStep - 1).map(({ uid, name, index, unit }) => {
                    const dname = groupData.type !== 'singles' ? unitDisplayName(unit) : name;
                    const photo = groupData.type !== 'singles' ? unitPhotoUrl(unit) : null;
                    const emoji = groupData.type !== 'singles' ? unitEmojiAvatar(unit) : (memberDataMap[uid]?.avatar ?? '');
                    return (
                      <div key={uid} className="lottery-revealed-item">
                        <span className="lottery-revealed-order">#{index + 1}</span>
                        {photo ? <img src={photo} alt="" className="unit-photo-sm" /> : <span className="lottery-revealed-avatar">{emoji || initials(name)}</span>}
                        <span className="lottery-revealed-name">{dname}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              <button className="btn-gold" onClick={revealNext} disabled={isAnimating} style={{ width: '100%', fontSize: '1.05rem', padding: '0.7rem' }}>
                {revealStep === 0 ? '🎲 גלה את המארח הראשון!'
                  : revealStep < hostingOrderWithNames.length - 1 ? '🎲 גלה את הבא!'
                  : '🎲 גלה את המארח האחרון!'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Hosting order — normal view (after seen or after closing animation) */}
      {hasLottery && (hasSeenLottery || revealStep === null) && revealStep === null && (
        <div className="card">
          <div className="card-title">סדר האירוחים</div>
          {groupData.reorderNote && (
            <div className="reorder-note-banner">📝 {groupData.reorderNote}</div>
          )}
          <div className="member-list">
            {hostingOrderWithNames.map(({ uid, name, index, event, unit }) => {
              const displayName = groupData.type !== 'singles' ? unitDisplayName(unit) : name;
              const photo = groupData.type !== 'singles' ? unitPhotoUrl(unit) : null;
              const emoji = groupData.type !== 'singles' ? unitEmojiAvatar(unit) : (memberDataMap[uid]?.avatar ?? '');
              return (
                <div key={uid} className="member-item">
                  <span className="member-order">#{index + 1}</span>
                  {photo ? <img src={photo} alt="" className="unit-photo-sm" /> : <div className="member-avatar">{emoji || initials(name)}</div>}
                  <span className="member-name">{displayName}</span>
                  {event?.confirmedDate ? (
                    <span className="chip green" style={{ fontSize: '0.72rem' }}>{formatDate(event.confirmedDate)}</span>
                  ) : event?.status === 'scheduling' ? (
                    <span className="chip" style={{ fontSize: '0.72rem' }}>תיאום...</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Members */}
      <div className="card">
        <div className="card-title">חברי הקבוצה ({groupData.members.length})</div>

        {groupData.type !== 'singles' && units.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {units.map((unit, ui) => {
              const color = UNIT_COLORS[ui % UNIT_COLORS.length];
              const photo = unitPhotoUrl(unit);
              const isMyUnit = myUnit !== null && unit[0] === myUnit[0];
              return (
                <div key={ui} style={{ background: `${color}18`, border: `1.5px solid ${color}`, borderRadius: 10, padding: '0.5rem 0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.3rem' }}>
                    {photo && <img src={photo} alt="" className="unit-photo-sm" />}
                    <div style={{ fontSize: '0.72rem', color, fontWeight: 700, letterSpacing: '0.05em' }}>
                      {groupData.type === 'couples' ? 'זוג' : 'שלשה'} {ui + 1}
                      {groupData.unitNames?.[unit[0]] && (
                        <span style={{ marginRight: '0.3rem', fontWeight: 500, fontSize: '0.8rem', color: 'var(--text)' }}>· {groupData.unitNames[unit[0]]}</span>
                      )}
                    </div>
                  </div>
                  {unit.map(uid => {
                    const uname = groupData.memberNames[uid] ?? uid;
                    const isMe = uid === myUid;
                    const isGroupCreator = uid === groupData.createdBy;
                    const dietary = memberDataMap[uid]?.dietary ?? [];
                    const foodNotes = memberDataMap[uid]?.foodNotes ?? '';
                    const avatarEmoji = memberDataMap[uid]?.avatar ?? '';
                    return (
                      <div key={uid} className="member-item" style={{ background: 'transparent', border: 'none', padding: '0.3rem 0' }}>
                        <div className="member-avatar" style={{ background: color }}>{avatarEmoji || initials(uname)}</div>
                        <div className="member-info">
                          <span className="member-name">{uname}{isMe && <span style={{ color: 'var(--text2)', fontWeight: 400 }}> (אני)</span>}</span>
                          {(dietary.length > 0 || foodNotes) && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                              <DietaryBadges tags={dietary} />
                              {foodNotes && <span className="food-note-text">{foodNotes}</span>}
                            </div>
                          )}
                        </div>
                        {isGroupCreator && <span className="member-host-badge">👑</span>}
                      </div>
                    );
                  })}
                  {isMyUnit && (
                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                      <button className="btn-sm-outline" onClick={() => photoInputRef.current?.click()} disabled={uploadingPhoto} style={{ fontSize: '0.75rem' }}>
                        {uploadingPhoto ? '...' : photo ? '🔄 תמונה' : '📸 תמונה'}
                      </button>
                      <button className="btn-sm-outline" onClick={() => { setUnitNameInput(groupData.unitNames?.[unit[0]] ?? ''); setEditingUnitName(true); }} style={{ fontSize: '0.75rem' }}>
                        ✏️ שם
                      </button>
                      {editingUnitName && (
                        <div style={{ display: 'flex', gap: '0.4rem', width: '100%', marginTop: '0.2rem' }}>
                          <input className="form-input" placeholder={`שם ה${unitWord} (לא חובה)`} value={unitNameInput} onChange={e => setUnitNameInput(e.target.value)} style={{ flex: 1, fontSize: '0.85rem' }} />
                          <button className="btn-sm-green" onClick={handleSaveUnitName}>שמור</button>
                          <button className="btn-sm-red" onClick={() => setEditingUnitName(false)}>✕</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {unassignedMembers.map(uid => {
              const uname = groupData.memberNames[uid] ?? uid;
              const isMe = uid === myUid;
              const isGroupCreator = uid === groupData.createdBy;
              const dietary = memberDataMap[uid]?.dietary ?? [];
              const foodNotes = memberDataMap[uid]?.foodNotes ?? '';
              const avatarEmoji = memberDataMap[uid]?.avatar ?? '';
              return (
                <div key={uid} className="member-item">
                  <div className="member-avatar">{avatarEmoji || initials(uname)}</div>
                  <div className="member-info">
                    <span className="member-name">{uname}{isMe && <span style={{ color: 'var(--text2)', fontWeight: 400 }}> (אני)</span>}</span>
                    {(dietary.length > 0 || foodNotes) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                        <DietaryBadges tags={dietary} />
                        {foodNotes && <span className="food-note-text">{foodNotes}</span>}
                      </div>
                    )}
                  </div>
                  {isGroupCreator && <span className="member-host-badge">👑 מנהל</span>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="member-list">
            {groupData.members.map(uid => {
              const uname = groupData.memberNames[uid] ?? uid;
              const isMe = uid === myUid;
              const isGroupCreator = uid === groupData.createdBy;
              const dietary = memberDataMap[uid]?.dietary ?? [];
              const foodNotes = memberDataMap[uid]?.foodNotes ?? '';
              const avatarEmoji = memberDataMap[uid]?.avatar ?? '';
              return (
                <div key={uid} className="member-item">
                  <div className="member-avatar">{avatarEmoji || initials(uname)}</div>
                  <div className="member-info">
                    <span className="member-name">{uname}{isMe && <span style={{ color: 'var(--text2)', fontWeight: 400 }}> (אני)</span>}</span>
                    {(dietary.length > 0 || foodNotes) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                        <DietaryBadges tags={dietary} />
                        {foodNotes && <span className="food-note-text">{foodNotes}</span>}
                      </div>
                    )}
                  </div>
                  {isGroupCreator && <span className="member-host-badge">👑 מנהל</span>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
