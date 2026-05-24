import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData, EventData, Rating, UserData } from '../../types';

interface Props {
  groupData: GroupData;
  events: EventData[];
  memberDataMap: Record<string, UserData>;
  myUid: string;
}

interface Participant {
  uid: string;
  name: string;
  event: EventData;
  avg: number;
  food: number;
  hosting: number;
  entertainment: number;
  ratingCount: number;
}

function calcScores(ratings: Record<string, Rating>) {
  const vals = Object.values(ratings);
  if (!vals.length) return { avg: 0, food: 0, hosting: 0, entertainment: 0, count: 0 };
  const food = Math.round((vals.reduce((s, r) => s + r.food, 0) / vals.length) * 10) / 10;
  const hosting = Math.round((vals.reduce((s, r) => s + (r.hosting ?? 0), 0) / vals.length) * 10) / 10;
  const entertainment = Math.round((vals.reduce((s, r) => s + r.entertainment, 0) / vals.length) * 10) / 10;
  const avg = Math.round(((food + hosting + entertainment) / 3) * 10) / 10;
  return { avg, food, hosting, entertainment, count: vals.length };
}

function placeLabel(place: number): string {
  if (place === 1) return '🥇';
  if (place === 2) return '🥈';
  if (place === 3) return '🥉';
  return `#${place}`;
}

export default function ResultsTab({ groupData, events, memberDataMap: _, myUid }: Props) {
  const [revealing, setRevealing] = useState(false);
  const isCreator = groupData.createdBy === myUid;

  const participants: Participant[] = events
    .filter(ev => Object.keys(ev.ratings).length > 0)
    .map(ev => {
      const scores = calcScores(ev.ratings);
      return {
        uid: ev.hostUid,
        name: groupData.memberNames[ev.hostUid] ?? ev.hostUid,
        event: ev,
        avg: scores.avg,
        food: scores.food,
        hosting: scores.hosting,
        entertainment: scores.entertainment,
        ratingCount: scores.count,
      };
    })
    .sort((a, b) => b.avg - a.avg);

  const totalEvents = events.length;
  const ratedEvents = events.filter(ev => Object.keys(ev.ratings).length > 0).length;
  const allRated = ratedEvents === totalEvents && totalEvents > 0;

  const revealIndex = groupData.revealIndex;
  const isRevealed = groupData.resultsRevealed;

  // How many places have been revealed (from last to first)
  const totalPlaces = participants.length;
  const revealedCount = isRevealed ? totalPlaces : Math.max(0, revealIndex + 1);

  // Places ordered from last to first for reveal
  const revealsInOrder = [...participants].reverse();

  async function revealNext() {
    if (revealing) return;
    setRevealing(true);
    const nextIndex = revealIndex + 1;
    const isLast = nextIndex >= totalPlaces - 1;
    await updateDoc(doc(db, 'groups', groupData.id), {
      revealIndex: nextIndex,
      resultsRevealed: isLast,
    });
    setRevealing(false);
  }

  async function startReveal() {
    if (!window.confirm('להתחיל את חשיפת התוצאות?')) return;
    setRevealing(true);
    await updateDoc(doc(db, 'groups', groupData.id), {
      revealIndex: 0,
      resultsRevealed: false,
    });
    setRevealing(false);
  }

  async function resetReveal() {
    if (!window.confirm('לאפס את החשיפה?')) return;
    await updateDoc(doc(db, 'groups', groupData.id), {
      revealIndex: -1,
      resultsRevealed: false,
    });
  }

  // Before any reveal
  if (revealIndex < 0) {
    return (
      <div className="results-page">
        <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>🏆</div>
        <div className="results-title">תוצאות התחרות</div>
        <div className="results-subtitle">
          {ratedEvents}/{totalEvents} ארוחות דורגו
        </div>

        {!allRated && (
          <p className="info-text" style={{ marginBottom: '1rem' }}>
            ממתין לסיום הדירוגים לפני החשיפה.
          </p>
        )}

        {/* Hidden placeholders */}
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

  // During / after reveal
  const winner = participants[0];

  return (
    <div className="results-page">
      {isRevealed && winner && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div className="applause">👏</div>
          <div className="results-title" style={{ color: 'var(--gold)' }}>🥇 {winner.name} מנצח!</div>
          <div className="results-subtitle">ממוצע: {winner.avg}/10</div>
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

      {/* Revealed places (in rank order) */}
      {revealsInOrder.slice(0, revealedCount).reverse().map((p, revealedIdx) => {
        const place = revealedIdx + 1;
        const placeFromBottom = totalPlaces - place;
        const isFirst = place === 1;
        const wasJustRevealed = placeFromBottom === revealedCount - 1;
        return (
          <div
            key={p.uid}
            className={`reveal-slot revealed ${isFirst ? 'first-place' : ''} ${wasJustRevealed ? 'just-revealed' : ''}`}
          >
            <div className={`place-badge place-${place <= 3 ? place : 'other'}`}>
              {placeLabel(place)}
            </div>
            <div style={{ flex: 1 }}>
              <div className="reveal-name">{p.name}</div>
              <div className="reveal-breakdown">
                🍽️ {p.food} • 🏠 {p.hosting} • 🎉 {p.entertainment}
                {' • '}{p.ratingCount} דירוגים
              </div>
            </div>
            <div>
              <div className="reveal-score">{p.avg}</div>
            </div>
          </div>
        );
      })}

      {/* Hidden remaining places */}
      {revealsInOrder.slice(revealedCount).map((_, i) => (
        <div key={i} className="hidden-result">
          <div className="member-avatar" style={{ background: 'var(--border)' }}>?</div>
          <span style={{ flex: 1, color: 'var(--text2)' }}>
            מקום #{totalPlaces - revealedCount - i}
          </span>
          <span style={{ color: 'var(--border)', fontSize: '1.2rem' }}>🔒</span>
        </div>
      ))}

      {/* Reveal next button */}
      {isCreator && !isRevealed && revealedCount < totalPlaces && (
        <button
          className="btn-gold"
          style={{ marginTop: '1.5rem', width: '100%' }}
          onClick={revealNext}
          disabled={revealing}
        >
          {revealing ? '...' : `🎭 גלה מקום #${totalPlaces - revealedCount}`}
        </button>
      )}

      {/* Reset for creator */}
      {isCreator && (revealIndex >= 0) && (
        <button
          className="btn-secondary"
          style={{ marginTop: '0.75rem', width: '100%', fontSize: '0.8rem' }}
          onClick={resetReveal}
        >
          🔄 אפס חשיפה
        </button>
      )}
    </div>
  );
}
