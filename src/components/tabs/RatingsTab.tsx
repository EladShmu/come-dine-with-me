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

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}/${m}/${y}`;
}

function isPastDate(iso: string) {
  return iso < new Date().toISOString().slice(0, 10);
}

function RatingSelector({
  label, value, onChange
}: { label: string; value: number; onChange: (n: number) => void }) {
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
  const sum = vals.reduce((s, r) => s + r.food + (r.hosting ?? 0) + r.entertainment, 0);
  return Math.round((sum / (vals.length * 3)) * 10) / 10;
}

interface RatingFormProps {
  event: EventData;
  ratingKey: string;   // uid key under which to store this rating
  hostName: string;
  onSaved: () => void;
}

function RatingForm({ event, ratingKey, hostName, onSaved }: RatingFormProps) {
  const existing = event.ratings[ratingKey];
  const [food, setFood] = useState(existing?.food ?? 0);
  const [hosting, setHosting] = useState(existing?.hosting ?? 0);
  const [entertainment, setEntertainment] = useState(existing?.entertainment ?? 0);
  const [note, setNote] = useState(existing?.note ?? '');
  const [saving, setSaving] = useState(false);

  const canSave = food > 0 && hosting > 0 && entertainment > 0;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    const rating: Rating = { food, hosting, entertainment, note: note.trim() || undefined };
    await updateDoc(doc(db, 'events', event.id), {
      [`ratings.${ratingKey}`]: rating,
    });
    setSaving(false);
    onSaved();
  }

  return (
    <div className="rating-section">
      <p style={{ fontSize: '0.85rem', color: 'var(--text2)', marginBottom: '0.25rem' }}>
        דרג את האירוח של <strong style={{ color: 'var(--text)' }}>{hostName}</strong>
      </p>
      <RatingSelector label="🍽️ אוכל" value={food} onChange={setFood} />
      <RatingSelector label="🏠 אירוח" value={hosting} onChange={setHosting} />
      <RatingSelector label="🎉 בידור" value={entertainment} onChange={setEntertainment} />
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
      <p className="info-text" style={{ marginTop: '0.3rem' }}>
        הציונים מוסתרים עד לחשיפת התוצאות.
      </p>
    </div>
  );
}

export default function RatingsTab({ groupData, events, myUid }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  if (groupData.status === 'forming' || events.length === 0) {
    return <p className="empty-hint">הדירוגים יפתחו לאחר כל ארוחה.</p>;
  }

  // For couples/triples: find my unit and use unit lead as rating key
  const myUnit = getUnitChunks(groupData).find(u => u.includes(myUid)) ?? [myUid];
  const myRatingKey = myUnit[0];

  const rateable = events.filter(ev => {
    const hostUnit = ev.hostUnit ?? [ev.hostUid];
    if (hostUnit.includes(myUid)) return false;       // I'm a host, skip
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
            const hostName = hostUnit.map(uid => groupData.memberNames[uid] ?? uid).join(' + ');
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
                    {/* Anonymous rater count */}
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
                          {((myRating.food + (myRating.hosting ?? 0) + myRating.entertainment) / 3).toFixed(1)}
                        </span>
                        <span className="rating-avg-label" style={{ marginRight: 'auto' }}>
                          🍽️{myRating.food} 🏠{myRating.hosting} 🎉{myRating.entertainment}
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
                        <span className="rating-avg-label" style={{ marginRight: 'auto' }}>
                          {ratingCount} דירוגים
                        </span>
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
            const hostName = hostUnit.map(uid => groupData.memberNames[uid] ?? uid).join(' + ');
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

      {myHostEvents.map(ev => (
        <div key={ev.id} className="card" style={{ opacity: 0.7 }}>
          <div className="card-title">האירוח שלי</div>
          <div className="rating-avg-bar">
            <span className="rating-avg-label">קיבלתי {Object.keys(ev.ratings).length} דירוגים</span>
            <span className="rating-avg-value">🔒</span>
          </div>
          <p className="info-text">הציון שלך מוסתר עד לחשיפה.</p>
        </div>
      ))}
    </div>
  );
}
