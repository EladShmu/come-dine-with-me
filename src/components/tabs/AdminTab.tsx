import { useState, useEffect } from 'react';
import { doc, updateDoc, arrayRemove, arrayUnion, deleteField, setDoc, getDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData, EventData, UserData, UNIT_COLORS, getUnitChunks } from '../../types';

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

export default function AdminTab({ groupData, events, memberDataMap, myUid }: Props) {
  const isLocked = groupData.isLocked;
  const hasLottery = groupData.hostingOrder.length > 0;
  const unitMultiplier = groupData.type === 'singles' ? 1 : groupData.type === 'couples' ? 2 : 3;
  const maxAllowedUnits = groupData.type === 'singles' ? 7 : groupData.type === 'couples' ? 5 : 3;
  const currentMaxUnits = groupData.maxParticipants / unitMultiplier;
  const minUnits = Math.max(2, Math.ceil(groupData.members.length / unitMultiplier));
  const unitWord = groupData.type === 'couples' ? 'זוג' : 'שלשה';
  const typeUnitLabel = groupData.type === 'singles' ? 'משתתפים' : groupData.type === 'couples' ? 'זוגות' : 'שלשות';

  const units = getUnitChunks(groupData);
  const assignedMembers = new Set(units.flat());
  const unassignedMembers = groupData.members.filter(uid => !assignedMembers.has(uid));
  const canRunLottery = groupData.type === 'singles'
    ? groupData.members.length >= 2
    : units.length >= 2 && unassignedMembers.length === 0;

  const [editingMax, setEditingMax] = useState(false);
  const [maxUnitsEdit, setMaxUnitsEdit] = useState(currentMaxUnits);
  const [selectedForPairing, setSelectedForPairing] = useState<string[]>([]);
  const [requesterNames, setRequesterNames] = useState<Record<string, string>>({});
  const joinRequests = groupData.joinRequests ?? [];

  // Lottery reveal state
  const [revealStep, setRevealStep] = useState<number | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);

  // Reorder state
  const [reorderList, setReorderList] = useState<string[]>(groupData.hostingOrder);
  const [reorderNote, setReorderNote] = useState('');
  const [savingReorder, setSavingReorder] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setReorderList([...groupData.hostingOrder]); }, [groupData.hostingOrder.join(',')]);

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

  useEffect(() => {
    joinRequests.forEach(async uid => {
      if (requesterNames[uid] || memberDataMap[uid]) return;
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const u = snap.data() as UserData;
        setRequesterNames(prev => ({ ...prev, [uid]: u.username }));
      }
    });
  }, [joinRequests.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  async function approveJoinRequest(uid: string) {
    const name = requesterNames[uid] ?? memberDataMap[uid]?.username ?? uid;
    await updateDoc(doc(db, 'groups', groupData.id), {
      members: arrayUnion(uid),
      [`memberNames.${uid}`]: name,
      joinRequests: arrayRemove(uid),
    });
    await updateDoc(doc(db, 'users', uid), { groups: arrayUnion(groupData.id) });
  }

  async function rejectJoinRequest(uid: string) {
    await updateDoc(doc(db, 'groups', groupData.id), { joinRequests: arrayRemove(uid) });
  }

  async function lockGroup() {
    if (!window.confirm('לנעול את הקבוצה? לא יהיה ניתן לצרף חברים חדשים.')) return;
    await updateDoc(doc(db, 'groups', groupData.id), { isLocked: true });
  }

  async function unlockGroup() {
    await updateDoc(doc(db, 'groups', groupData.id), { isLocked: false });
  }

  async function saveMaxParticipants() {
    await updateDoc(doc(db, 'groups', groupData.id), { maxParticipants: maxUnitsEdit * unitMultiplier });
    setEditingMax(false);
  }

  async function runLottery() {
    if (!window.confirm('להגריל את סדר האירוחים? לא ניתן לבטל אחרי.')) return;
    if (groupData.type === 'singles') {
      const shuffled = [...groupData.members].sort(() => Math.random() - 0.5);
      await updateDoc(doc(db, 'groups', groupData.id), { hostingOrder: shuffled, isLocked: true });
      for (let i = 0; i < shuffled.length; i++) {
        const eventId = `${groupData.id}_${i}`;
        await setDoc(doc(db, 'events', eventId), {
          id: eventId, groupId: groupData.id, hostUid: shuffled[i], hostUnit: [shuffled[i]],
          orderIndex: i, status: 'scheduling', confirmedDate: null, availability: {},
          menu: null, menuNote: '', menuUploadedAt: null, ratings: {},
        });
      }
    } else {
      const shuffledUnits = [...units].sort(() => Math.random() - 0.5);
      const hostingOrder = shuffledUnits.map(u => u[0]);
      await updateDoc(doc(db, 'groups', groupData.id), { hostingOrder, isLocked: true, units: shuffledUnits.flat() });
      for (let i = 0; i < shuffledUnits.length; i++) {
        const eventId = `${groupData.id}_${i}`;
        await setDoc(doc(db, 'events', eventId), {
          id: eventId, groupId: groupData.id, hostUid: shuffledUnits[i][0], hostUnit: shuffledUnits[i],
          orderIndex: i, status: 'scheduling', confirmedDate: null, availability: {},
          menu: null, menuNote: '', menuUploadedAt: null, ratings: {},
        });
      }
    }
    setRevealStep(0);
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

  function moveUp(i: number) {
    if (i === 0) return;
    const next = [...reorderList];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    setReorderList(next);
  }

  function moveDown(i: number) {
    if (i >= reorderList.length - 1) return;
    const next = [...reorderList];
    [next[i], next[i + 1]] = [next[i + 1], next[i]];
    setReorderList(next);
  }

  async function saveReorder() {
    if (!window.confirm('לשנות את סדר האירוחים? השינוי יהיה גלוי לכל החברים.')) return;
    setSavingReorder(true);
    try {
      const batch = writeBatch(db);
      reorderList.forEach((uid, newIndex) => {
        const ev = events.find(e => (e.hostUnit ?? [e.hostUid])[0] === uid);
        if (ev) batch.update(doc(db, 'events', ev.id), { orderIndex: newIndex });
      });
      await batch.commit();
      await updateDoc(doc(db, 'groups', groupData.id), {
        hostingOrder: reorderList,
        reorderNote: reorderNote.trim() || null,
      });
      setReorderNote('');
    } finally {
      setSavingReorder(false);
    }
  }

  function handleSelectForPairing(uid: string) {
    const next = selectedForPairing.includes(uid)
      ? selectedForPairing.filter(u => u !== uid)
      : [...selectedForPairing, uid];
    if (next.length === unitMultiplier) {
      updateDoc(doc(db, 'groups', groupData.id), { units: [...units, next].flat() });
      setSelectedForPairing([]);
    } else {
      setSelectedForPairing(next);
    }
  }

  async function removeUnit(idx: number) {
    const unit = units[idx];
    const newUnits = units.filter((_, i) => i !== idx);
    const updates: Record<string, unknown> = { units: newUnits.flat() };
    if (groupData.unitNames?.[unit[0]]) updates[`unitNames.${unit[0]}`] = deleteField();
    if (groupData.unitPhotos?.[unit[0]]) updates[`unitPhotos.${unit[0]}`] = deleteField();
    await updateDoc(doc(db, 'groups', groupData.id), updates);
  }

  async function removeMember(uid: string) {
    if (!window.confirm(`להסיר את ${groupData.memberNames[uid]}?`)) return;
    const newUnits = units.map(u => u.filter(m => m !== uid)).filter(u => u.length > 0);
    await updateDoc(doc(db, 'groups', groupData.id), {
      members: arrayRemove(uid),
      [`memberNames.${uid}`]: deleteField(),
      ...(groupData.type !== 'singles' ? { units: newUnits.flat() } : {}),
    });
    await updateDoc(doc(db, 'users', uid), { groups: arrayRemove(groupData.id) });
  }

  return (
    <div style={{ maxWidth: '100%', overflowX: 'hidden' }}>
      {/* Join requests */}
      {joinRequests.length > 0 && (
        <div className="card">
          <div className="card-title">בקשות הצטרפות ({joinRequests.length})</div>
          {joinRequests.map(uid => {
            const name = requesterNames[uid] ?? memberDataMap[uid]?.username ?? uid;
            return (
              <div key={uid} className="join-request-row">
                <span className="join-request-name">{name}</span>
                <button className="btn-sm-green" onClick={() => approveJoinRequest(uid)}>אשר</button>
                <button className="btn-sm-red" onClick={() => rejectJoinRequest(uid)}>דחה</button>
              </div>
            );
          })}
        </div>
      )}

      {/* Menu enabled toggle */}
      {!hasLottery && (
        <div className="card">
          <div className="card-title">הגדרות מתקדמות</div>
          <div className="toggle-row">
            <label>אפשר העלאת תפריטים לפני הגרלה</label>
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={!!groupData.menuEnabled}
                onChange={e => updateDoc(doc(db, 'groups', groupData.id), { menuEnabled: e.target.checked })}
              />
              <span className="toggle-slider" />
            </label>
          </div>
        </div>
      )}

      {/* Max participants */}
      {groupData.status === 'forming' && (
        <div className="card">
          <div className="card-title">הגדרות קבוצה</div>
          <div style={{ background: 'var(--bg3)', borderRadius: 8, padding: '0.6rem 0.75rem', marginBottom: '0.5rem' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text2)', marginBottom: '0.4rem' }}>מקסימום {typeUnitLabel}:</div>
            {editingMax ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button className="cal-nav-btn" onClick={() => setMaxUnitsEdit(u => Math.max(minUnits, u - 1))} disabled={maxUnitsEdit <= minUnits}>−</button>
                <span style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--gold)', minWidth: '2rem', textAlign: 'center' }}>
                  {maxUnitsEdit}
                  {groupData.type !== 'singles' && (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text2)', fontWeight: 400 }}> ({maxUnitsEdit * unitMultiplier} אנשים)</span>
                  )}
                </span>
                <button className="cal-nav-btn" onClick={() => setMaxUnitsEdit(u => Math.min(maxAllowedUnits, u + 1))} disabled={maxUnitsEdit >= maxAllowedUnits}>+</button>
                <button className="btn-primary" onClick={saveMaxParticipants} style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem' }}>שמור</button>
                <button className="btn-secondary" onClick={() => { setEditingMax(false); setMaxUnitsEdit(currentMaxUnits); }} style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem' }}>ביטול</button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontWeight: 700, color: 'var(--gold)', fontSize: '1.1rem' }}>
                  {currentMaxUnits}
                  {groupData.type !== 'singles' && (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text2)', fontWeight: 400 }}> ({groupData.maxParticipants} אנשים)</span>
                  )}
                </span>
                <button className="btn-secondary" onClick={() => { setEditingMax(true); setMaxUnitsEdit(currentMaxUnits); }} style={{ padding: '0.2rem 0.6rem', fontSize: '0.78rem' }}>✏️ ערוך</button>
              </div>
            )}
          </div>

          {/* Remove members */}
          {groupData.members.length > 0 && (
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text2)', marginBottom: '0.4rem' }}>הסרת חברים:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                {groupData.members.filter(uid => uid !== myUid).map(uid => (
                  <button key={uid} className="btn-sm-red" onClick={() => removeMember(uid)} style={{ fontSize: '0.78rem' }}>
                    ✕ {groupData.memberNames[uid] ?? uid}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Admin unit pairing */}
      {groupData.type !== 'singles' && groupData.status === 'forming' && !hasLottery && (
        <div className="card">
          <div className="card-title">{groupData.type === 'couples' ? 'הצמד זוגות' : 'הצמד שלשות'}</div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text2)', marginBottom: '0.5rem' }}>
            בחר {unitMultiplier} חברים ({selectedForPairing.length}/{unitMultiplier}):
          </div>

          {unassignedMembers.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
              {unassignedMembers.map(uid => {
                const name = groupData.memberNames[uid] ?? uid;
                const sel = selectedForPairing.includes(uid);
                return (
                  <button
                    key={uid}
                    onClick={() => handleSelectForPairing(uid)}
                    className={`pairing-tile${sel ? ' selected' : ''}`}
                    disabled={!sel && selectedForPairing.length >= unitMultiplier}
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

          {selectedForPairing.length > 0 && selectedForPairing.length < unitMultiplier && (
            <p className="info-text">בחר עוד {unitMultiplier - selectedForPairing.length} חברים</p>
          )}

          {units.map((unit, ui) => {
            const color = UNIT_COLORS[ui % UNIT_COLORS.length];
            return (
              <div key={ui} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.3rem', background: `${color}22`, border: `1.5px solid ${color}`, borderRadius: 8, padding: '0.35rem 0.6rem' }}>
                <span style={{ color, fontWeight: 700, fontSize: '0.8rem' }}>{unitWord} {ui + 1}</span>
                <span style={{ flex: 1, fontSize: '0.85rem' }}>{unitDisplayName(unit)}</span>
                <button className="remove-btn" onClick={() => removeUnit(ui)}>✕</button>
              </div>
            );
          })}

          {unassignedMembers.length === 0 && units.length >= 2 && (
            <p className="info-text" style={{ color: 'var(--green)' }}>✅ כל החברים הוצמדו — אפשר לנעול ולהגריל!</p>
          )}
        </div>
      )}

      {/* Lock / Lottery */}
      {groupData.status === 'forming' && (
        <div className="card">
          <div className="card-title">נעילה והגרלה</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {!isLocked ? (
              <button className="btn-secondary" onClick={lockGroup}>🔒 נעל קבוצה (סגור הצטרפות)</button>
            ) : (
              <>
                <button className="btn-secondary" onClick={unlockGroup}>🔓 פתח קבוצה מחדש</button>
                {!hasLottery && (
                  canRunLottery ? (
                    <button className="btn-gold" onClick={runLottery}>🎲 הגרלה</button>
                  ) : (
                    <p className="info-text">
                      {groupData.type !== 'singles' && unassignedMembers.length > 0
                        ? 'הצמד את כל החברים לפני ההגרלה.'
                        : 'נדרשים לפחות 2 חברים להגרלה.'}
                    </p>
                  )
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Hosting order + reorder (after lottery) */}
      {hasLottery && (
        <div className="card">
          <div className="card-title">סדר האירוחים</div>
          {groupData.reorderNote && (
            <div className="reorder-note-banner">📝 {groupData.reorderNote}</div>
          )}
          {reorderList.map((uid, i) => {
            const unit = units.find(u => u[0] === uid) ?? [uid];
            const dname = unitDisplayName(unit);
            return (
              <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.3rem 0', borderBottom: '1px solid var(--bg3)' }}>
                <span style={{ color: 'var(--gold)', fontWeight: 800, minWidth: '1.8rem', fontSize: '0.88rem' }}>#{i + 1}</span>
                <span style={{ flex: 1, fontSize: '0.88rem', wordBreak: 'break-word' }}>{dname}</span>
                <button className="cal-nav-btn" onClick={() => moveUp(i)} disabled={i === 0} style={{ padding: '0.1rem 0.45rem', fontSize: '0.7rem' }}>▲</button>
                <button className="cal-nav-btn" onClick={() => moveDown(i)} disabled={i >= reorderList.length - 1} style={{ padding: '0.1rem 0.45rem', fontSize: '0.7rem' }}>▼</button>
              </div>
            );
          })}
          {JSON.stringify(reorderList) !== JSON.stringify(groupData.hostingOrder) && (
            <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <textarea
                className="form-input"
                placeholder="הסבר לשינוי הסדר (יופיע לכל חברי הקבוצה)..."
                value={reorderNote}
                onChange={e => setReorderNote(e.target.value)}
                rows={2}
              />
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button className="btn-primary" onClick={saveReorder} disabled={savingReorder} style={{ flex: 1 }}>
                  {savingReorder ? '...' : '💾 שמור שינוי'}
                </button>
                <button className="btn-secondary" onClick={() => { setReorderList([...groupData.hostingOrder]); setReorderNote(''); }}>
                  ביטול
                </button>
              </div>
            </div>
          )}
          <button className="btn-secondary" onClick={() => setRevealStep(0)} style={{ marginTop: '0.6rem', width: '100%', fontSize: '0.85rem' }}>
            🎲 הצג הגרלה שוב
          </button>
        </div>
      )}

      {/* Lottery animation (admin sees after running it) */}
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
            // Last person shown — wait for "show table" press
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

              <button
                className="btn-gold"
                onClick={revealNext}
                disabled={isAnimating}
                style={{ width: '100%', fontSize: '1.05rem', padding: '0.7rem' }}
              >
                {revealStep === 0 ? '🎲 גלה את המארח הראשון!'
                  : revealStep < hostingOrderWithNames.length - 1 ? '🎲 גלה את הבא!'
                  : '🎲 גלה את המארח האחרון!'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
