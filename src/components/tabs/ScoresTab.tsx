import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData, EventData, Rating, UserData, getUnitChunks } from '../../types';

interface Props {
  groupData: GroupData;
  events: EventData[];
  myUid: string;
  memberDataMap: Record<string, UserData>;
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}/${m}/${y}`;
}

function isPastDate(iso: string) {
  return iso < new Date().toISOString().slice(0, 10);
}

function initials(name: string) { return name[0]?.toUpperCase() ?? '?'; }

function unitDisplayName(unit: string[], groupData: GroupData): string {
  return groupData.unitNames?.[unit[0]] || unit.map(u => groupData.memberNames[u] ?? u).join(' + ');
}
function unitPhotoUrl(unit: string[], groupData: GroupData): string | null {
  return groupData.unitPhotos?.[unit[0]] ?? null;
}

// ─── Ratings section ──────────────────────────────────────────────────────────

function RatingSelector({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="rating-row">
      <div className="rating-label">{label}</div>
      <div className="rating-stars">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
          <button
            key={n}
            className={`rating-btn ${value === n ? 'selected' : ''} ${n >= 7 && value === n ? 'high' : ''}`}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function calcAvg(ratings: Record<string, Rating>): number | null {
  const vals = Object.values(ratings);
  if (!vals.length) return null;
  return Math.round(vals.reduce((s, r) => s + (r.food + r.entertainment) / 2, 0) * 10) / 10;
}

interface RatingFormProps {
  event: EventData;
  ratingKey: string;
  hostName: string;
  onSaved: () => void;
}

function RatingForm({ event, ratingKey, hostName, onSaved }: RatingFormProps) {
  const existing = event.ratings[ratingKey];
  const [food, setFood] = useState(existing?.food ?? 0);
  const [entertainment, setEntertainment] = useState(existing?.entertainment ?? 0);
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);

  const canSave = food > 0 && entertainment > 0;
  const myComposite = canSave ? ((food + entertainment) / 2).toFixed(1) : null;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    const rating: Rating = { food, entertainment, note: note.trim() || undefined };
    await updateDoc(doc(db, 'events', event.id), { [`ratings.${ratingKey}`]: rating });
    setSaving(false);
    onSaved();
  }

  return (
    <div className="rating-section">
      <p style={{ fontSize: '0.85rem', color: 'var(--text2)', marginBottom: '0.25rem' }}>
        דרג את האירוח של <strong style={{ color: 'var(--text)' }}>{hostName}</strong>
      </p>
      <RatingSelector label="🍽️ אוכל" value={food} onChange={setFood} />
      <RatingSelector label="🎉 בידור" value={entertainment} onChange={setEntertainment} />
      {myComposite && (
        <div style={{ fontSize: '0.82rem', color: 'var(--text2)', marginBottom: '0.25rem', textAlign: 'center' }}>
          הציון המשוכלל שלי: <strong style={{ color: 'var(--gold)' }}>{myComposite}</strong>
        </div>
      )}
      <div className="form-group" style={{ marginTop: '0.25rem' }}>
        <label className="form-label">הערה (אופציונלי)</label>
        <textarea
          className="form-input"
          placeholder="מה הכי בלט?"
          value={note}
          onChange={e => setNote(e.target.value)}
          rows={2}
        />
      </div>
      <button className="btn-primary" onClick={handleSave} disabled={!canSave || saving}>
        {saving ? '...' : existing ? '✅ עדכן ציון' : '✅ שלח ציון'}
      </button>
      <p className="info-text" style={{ marginTop: '0.3rem' }}>הציונים מוסתרים עד לחשיפת התוצאות.</p>
    </div>
  );
}

function RatingsSection({ groupData, events, myUid, isRevealed }: { groupData: GroupData; events: EventData[]; myUid: string; isRevealed: boolean }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  if (groupData.status === 'forming' || events.length === 0) {
    return <p className="empty-hint">הדירוגים יפתחו לאחר כל ארוחה.</p>;
  }

  const myRatingKey = myUid;

  const rateable = events.filter(ev => {
    const hostUnit = ev.hostUnit ?? [ev.hostUid];
    if (hostUnit.includes(myUid)) return false;
    if (!ev.confirmedDate || !isPastDate(ev.confirmedDate)) return false;
    return true;
  });

  const notRateableYet = events.filter(ev => {
    const hostUnit = ev.hostUnit ?? [ev.hostUid];
    if (hostUnit.includes(myUid)) return false;
    if (ev.confirmedDate && !isPastDate(ev.confirmedDate)) return true;
    if (!ev.confirmedDate) return true;
    return false;
  });

  const myHostEvents = events.filter(ev => (ev.hostUnit ?? [ev.hostUid]).includes(myUid));

  return (
    <div>
      {rateable.length === 0 && notRateableYet.length === 0 && myHostEvents.length === 0 && (
        <p className="empty-hint">אין ארוחות לדרג עדיין.</p>
      )}

      {rateable.length > 0 && (
        <>
          <div className="section-title">ממתינים לדירוג</div>
          {rateable.map(ev => {
            const hostUnit = ev.hostUnit ?? [ev.hostUid];
            const hostName = unitDisplayName(hostUnit, groupData);
            const myRating = ev.ratings[myRatingKey];
            const isExpanded = expandedId === ev.id;
            const rated = !!myRating && !savedIds.has(ev.id);
            const ratingCount = Object.keys(ev.ratings).length;

            return (
              <div key={ev.id} className="event-card">
                <div className="event-card-header" onClick={() => setExpandedId(isExpanded ? null : ev.id)}>
                  <div>
                    <div className="event-host">{hostName}</div>
                    <div className="event-order">
                      {ev.confirmedDate ? formatDate(ev.confirmedDate) : ''}
                      {' • '}
                      {isExpanded ? '▲ סגור' : '▼ דרג'}
                    </div>
                  </div>
                  <span className={`event-status-badge ${rated ? 'status-completed' : 'status-scheduling'}`}>
                    {rated ? '✅ דורגה' : '⭐ לדירוג'}
                  </span>
                </div>
                {isExpanded && (
                  <div className="event-card-body">
                    {ratingCount > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>דירגו:</span>
                        {Array.from({ length: ratingCount }).map((_, i) => (
                          <div key={i} className="anon-avatar">?</div>
                        ))}
                      </div>
                    )}
                    {rated && (
                      <div className="rating-avg-bar" style={{ marginBottom: '0.75rem' }}>
                        <span className="rating-avg-label">הציון שלי:</span>
                        <span className="rating-avg-value">
                          {((myRating.food + myRating.entertainment) / 2).toFixed(1)}
                        </span>
                        <span className="rating-avg-label" style={{ marginRight: 'auto' }}>
                          🍽️{myRating.food} 🎉{myRating.entertainment}
                        </span>
                      </div>
                    )}
                    <RatingForm
                      event={ev}
                      ratingKey={myRatingKey}
                      hostName={hostName}
                      onSaved={() => setSavedIds(prev => new Set([...prev, ev.id]))}
                    />
                    {calcAvg(ev.ratings) !== null && (
                      <div className="rating-avg-bar" style={{ marginTop: '0.75rem' }}>
                        <span className="rating-avg-label">ממוצע קבוצה:</span>
                        <span className="rating-avg-value">🔒</span>
                        <span className="rating-avg-label" style={{ marginRight: 'auto' }}>{ratingCount} דירוגים</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {notRateableYet.length > 0 && (
        <>
          <div className="section-title" style={{ marginTop: '1rem' }}>ארוחות עתידיות</div>
          {notRateableYet.map(ev => {
            const hostUnit = ev.hostUnit ?? [ev.hostUid];
            const hostName = unitDisplayName(hostUnit, groupData);
            return (
              <div key={ev.id} className="hidden-result">
                <span style={{ flex: 1, fontSize: '0.9rem' }}>{hostName}</span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text2)' }}>
                  {ev.confirmedDate ? formatDate(ev.confirmedDate) : 'תאריך לא נקבע'}
                </span>
              </div>
            );
          })}
        </>
      )}

      {myHostEvents.map(ev => {
        const scores = calcScores(ev.ratings);
        return (
          <div key={ev.id} className="card" style={{ opacity: isRevealed ? 1 : 0.7 }}>
            <div className="card-title">האירוח שלי</div>
            <div className="rating-avg-bar">
              <span className="rating-avg-label">קיבלתי {Object.keys(ev.ratings).length} דירוגים</span>
              {isRevealed ? (
                <span className="rating-avg-value" style={{ color: 'var(--gold)' }}>{scores.total}</span>
              ) : (
                <span className="rating-avg-value">🔒</span>
              )}
            </div>
            {isRevealed
              ? <p className="info-text">🍽️ {scores.food} • 🎉 {scores.entertainment}</p>
              : <p className="info-text">הציון שלך מוסתר עד לחשיפה.</p>
            }
          </div>
        );
      })}
    </div>
  );
}

// ─── Results section ──────────────────────────────────────────────────────────

interface Participant {
  uid: string;
  hostUnit: string[];
  name: string;
  photo: string | null;
  emoji: string;
  total: number;
  food: number;
  entertainment: number;
  ratingCount: number;
}

function calcScores(ratings: Record<string, Rating>) {
  const vals = Object.values(ratings);
  if (!vals.length) return { total: 0, food: 0, entertainment: 0, count: 0 };
  const safe = (n: unknown) => (typeof n === 'number' && !isNaN(n) ? n : 0);
  const food = Math.round((vals.reduce((s, r) => s + safe(r.food), 0) / vals.length) * 10) / 10;
  const entertainment = Math.round((vals.reduce((s, r) => s + safe(r.entertainment), 0) / vals.length) * 10) / 10;
  const total = Math.round(vals.reduce((s, r) => s + (safe(r.food) + safe(r.entertainment)) / 2, 0) * 10) / 10;
  return { total, food, entertainment, count: vals.length };
}

function placeLabel(place: number): string {
  if (place === 1) return '🥇';
  if (place === 2) return '🥈';
  if (place === 3) return '🥉';
  return `#${place}`;
}

function ReceivedBreakdown({ hostUnit, events, groupData }: { hostUnit: string[]; events: EventData[]; groupData: GroupData }) {
  const hostedEvent = events.find(ev => (ev.hostUnit ?? [ev.hostUid]).some(uid => hostUnit.includes(uid)));
  if (!hostedEvent) return null;

  const ratingUnits = getUnitChunks(groupData).filter(u => !u.some(uid => hostUnit.includes(uid)));
  // singles fallback: group raters by uid
  const effectiveUnits = ratingUnits.length > 0
    ? ratingUnits
    : Object.keys(hostedEvent.ratings).filter(uid => !hostUnit.includes(uid)).map(uid => [uid]);

  return (
    <div style={{ borderTop: '1px solid var(--border)', marginTop: '0.6rem', paddingTop: '0.5rem', width: '100%', textAlign: 'right' }}>
      <div style={{ fontSize: '0.73rem', color: 'var(--text2)', marginBottom: '0.35rem' }}>פירוט הציונים שקיבלו:</div>
      {effectiveUnits.map(unit => {
        const unitName = unitDisplayName(unit, groupData);
        const memberRatings = unit.map(uid => ({ uid, r: hostedEvent.ratings[uid] })).filter(x => x.r);
        if (!memberRatings.length) return null;
        const combined = Math.round(
          memberRatings.reduce((s, { r }) => s + ((r.food ?? 0) + (r.entertainment ?? 0)) / 2, 0) * 10
        ) / 10;
        return (
          <div key={unit[0]} style={{ padding: '0.25rem 0', borderBottom: '1px solid var(--bg3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
              <span style={{ color: 'var(--text2)' }}>{unitName}</span>
              <span style={{ fontWeight: 700 }}>{combined}</span>
            </div>
            {memberRatings.map(({ uid, r }) => (
              <div key={uid} style={{ fontSize: '0.72rem', color: 'var(--text2)', display: 'flex', justifyContent: 'space-between' }}>
                <span>{groupData.memberNames[uid] ?? uid}</span>
                <span>🍽️{r.food} 🎉{r.entertainment} = {((r.food ?? 0) + (r.entertainment ?? 0)) / 2}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function ResultsSection({ groupData, events, myUid, memberDataMap }: { groupData: GroupData; events: EventData[]; myUid: string; memberDataMap: Record<string, UserData> }) {
  const [revealing, setRevealing] = useState(false);
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const isCreator = groupData.createdBy === myUid;

  const participants: Participant[] = events
    .filter(ev => Object.keys(ev.ratings).length > 0)
    .map(ev => {
      const hostUnit = ev.hostUnit ?? [ev.hostUid];
      const scores = calcScores(ev.ratings);
      return {
        uid: ev.hostUid,
        hostUnit,
        name: unitDisplayName(hostUnit, groupData),
        photo: unitPhotoUrl(hostUnit, groupData),
        emoji: memberDataMap[hostUnit[0]]?.avatar ?? '',
        total: scores.total,
        food: scores.food,
        entertainment: scores.entertainment,
        ratingCount: scores.count,
      };
    })
    .sort((a, b) => b.total - a.total);

  const totalEvents = events.length;
  const ratedEvents = events.filter(ev => Object.keys(ev.ratings).length > 0).length;
  const allRated = ratedEvents === totalEvents && totalEvents > 0;
  const revealIndex = groupData.revealIndex;
  const isRevealed = groupData.resultsRevealed;
  const totalPlaces = participants.length;
  const revealedCount = isRevealed ? totalPlaces : Math.max(0, revealIndex + 1);
  const revealsInOrder = [...participants].reverse();

  async function revealNext() {
    if (revealing) return;
    setRevealing(true);
    const nextIndex = revealIndex + 1;
    const isLast = nextIndex >= totalPlaces - 1;
    await updateDoc(doc(db, 'groups', groupData.id), { revealIndex: nextIndex, resultsRevealed: isLast });
    setRevealing(false);
  }

  async function startReveal() {
    if (!window.confirm('להתחיל את חשיפת התוצאות?')) return;
    setRevealing(true);
    await updateDoc(doc(db, 'groups', groupData.id), { revealIndex: 0, resultsRevealed: false });
    setRevealing(false);
  }

  async function resetReveal() {
    if (!window.confirm('לאפס את החשיפה?')) return;
    await updateDoc(doc(db, 'groups', groupData.id), { revealIndex: -1, resultsRevealed: false });
  }

  if (revealIndex < 0) {
    return (
      <div className="results-page">
        <div style={{ fontSize: '2.5rem', marginBottom: '0.4rem' }}>🏆</div>
        <div className="results-title">תוצאות התחרות</div>
        <div className="results-subtitle">{ratedEvents}/{totalEvents} ארוחות דורגו</div>
        {!allRated && <p className="info-text" style={{ marginBottom: '1rem' }}>ממתין לסיום הדירוגים.</p>}
        {participants.map((_, i) => (
          <div key={i} className="hidden-result">
            <div className="member-avatar" style={{ background: 'var(--border)' }}>?</div>
            <span style={{ flex: 1, color: 'var(--text2)' }}>מקום #{participants.length - i}</span>
            <span style={{ color: 'var(--border)', fontSize: '1.2rem' }}>🔒</span>
          </div>
        ))}
        {isCreator && allRated && (
          <button className="btn-gold" style={{ marginTop: '1.5rem', width: '100%' }} onClick={startReveal} disabled={revealing}>
            {revealing ? '...' : '🎬 התחל חשיפת תוצאות!'}
          </button>
        )}
        {!isCreator && allRated && (
          <p className="info-text" style={{ marginTop: '1rem' }}>
            {groupData.memberNames[groupData.createdBy]} יתחיל את חשיפת התוצאות.
          </p>
        )}
      </div>
    );
  }

  const winner = participants[0];
  return (
    <div className="results-page">
      {isRevealed && winner && (
        <div style={{ marginBottom: '1.5rem' }}>
          {winner.photo
            ? <img src={winner.photo} alt="" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover', border: '3px solid var(--gold)', marginBottom: '0.5rem' }} />
            : <div className="applause">👏</div>
          }
          <div className="results-title" style={{ color: 'var(--gold)' }}>🥇 {winner.name} מנצח!</div>
          <div className="results-subtitle">ציון כולל: {winner.total}</div>
          {groupData.prize && (
            <div className="prize-box" style={{ marginTop: '0.75rem', maxWidth: 300, margin: '0.75rem auto 0' }}>
              <div className="prize-emoji">🏆</div>
              <div className="prize-label">הפרס</div>
              <div className="prize-value">{groupData.prize}</div>
            </div>
          )}
        </div>
      )}
      {!isRevealed && (
        <div style={{ marginBottom: '1rem' }}>
          <div className="results-title">חשיפת התוצאות</div>
          <div className="results-subtitle">מגלים מקום אחרי מקום...</div>
        </div>
      )}
      {revealsInOrder.slice(0, revealedCount).reverse().map((p, revealedIdx) => {
        const place = revealedIdx + 1;
        const placeFromBottom = totalPlaces - place;
        const wasJustRevealed = placeFromBottom === revealedCount - 1;
        const isExpanded = expandedUid === p.uid;
        return (
          <div
            key={p.uid}
            className={`reveal-slot revealed ${place === 1 ? 'first-place' : place === 2 ? 'second-place' : place === 3 ? 'third-place' : ''} ${wasJustRevealed ? 'just-revealed' : ''}`}
            style={{ flexDirection: 'column', alignItems: 'stretch', cursor: isRevealed ? 'pointer' : 'default' }}
            onClick={isRevealed ? () => setExpandedUid(isExpanded ? null : p.uid) : undefined}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div className={`place-badge place-${place <= 3 ? place : 'other'}`}>{placeLabel(place)}</div>
              {p.photo
                ? <img src={p.photo} alt="" style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                : <div className="member-avatar" style={{ flexShrink: 0 }}>{p.emoji || initials(p.name)}</div>
              }
              <div style={{ flex: 1 }}>
                <div className="reveal-name">{p.name} {isRevealed && <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>{isExpanded ? '▲' : '▼'}</span>}</div>
                <div className="reveal-breakdown">ממוצע לאדם: {(p.total / p.ratingCount).toFixed(1)} • {p.ratingCount} מדרגים</div>
              </div>
              <div className="reveal-score">{p.total}</div>
            </div>
            {isRevealed && isExpanded && (
              <ReceivedBreakdown hostUnit={p.hostUnit} events={events} groupData={groupData} />
            )}
          </div>
        );
      })}
      {revealsInOrder.slice(revealedCount).map((_, i) => (
        <div key={i} className="hidden-result">
          <div className="member-avatar" style={{ background: 'var(--border)' }}>?</div>
          <span style={{ flex: 1, color: 'var(--text2)' }}>מקום #{totalPlaces - revealedCount - i}</span>
          <span style={{ color: 'var(--border)', fontSize: '1.2rem' }}>🔒</span>
        </div>
      ))}
      {isCreator && !isRevealed && revealedCount < totalPlaces && (
        <button className="btn-gold" style={{ marginTop: '1.5rem', width: '100%' }} onClick={revealNext} disabled={revealing}>
          {revealing ? '...' : `🎭 גלה מקום #${totalPlaces - revealedCount}`}
        </button>
      )}
      {isCreator && revealIndex >= 0 && (
        <button className="btn-secondary" style={{ marginTop: '0.75rem', width: '100%', fontSize: '0.8rem' }} onClick={resetReveal}>
          🔄 אפס חשיפה
        </button>
      )}
    </div>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────

export default function ScoresTab({ groupData, events, myUid, memberDataMap }: Props) {
  return (
    <div>
      <RatingsSection groupData={groupData} events={events} myUid={myUid} isRevealed={groupData.resultsRevealed} />
      <div className="section-divider" style={{ margin: '1.5rem 0 1rem' }}>
        <span>🏆 תוצאות</span>
      </div>
      <ResultsSection groupData={groupData} events={events} myUid={myUid} memberDataMap={memberDataMap} />
    </div>
  );
}
