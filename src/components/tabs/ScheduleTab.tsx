import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData, EventData, UserData, HEBREW_MONTHS, HEBREW_DAYS_SHORT } from '../../types';

interface Props {
  groupData: GroupData;
  events: EventData[];
  myUid: string;
  memberDataMap: Record<string, UserData>;
}

function toISO(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ב${HEBREW_MONTHS[m - 1]} ${y}`;
}

function isoWeek(date: Date): [number, number] {
  const tmp = new Date(date);
  tmp.setHours(0, 0, 0, 0);
  tmp.setDate(tmp.getDate() + 4 - (tmp.getDay() || 7));
  const yearStart = new Date(tmp.getFullYear(), 0, 1);
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return [tmp.getFullYear(), week];
}

function getOverlap(availability: Record<string, string[]>, members: string[]): string[] {
  if (members.length === 0) return [];
  const allDates = new Set<string>();
  members.forEach(uid => (availability[uid] ?? []).forEach(d => allDates.add(d)));
  return [...allDates].filter(date =>
    members.every(uid => (availability[uid] ?? []).includes(date))
  ).sort();
}

function getValidDates(overlap: string[], prevDate: string | null): string[] {
  const today = new Date().toISOString().slice(0, 10);
  const future = overlap.filter(d => d >= today);
  if (!prevDate) return future;
  return future.filter(date => {
    const prev = new Date(prevDate + 'T12:00:00');
    const curr = new Date(date + 'T12:00:00');
    const dayDiff = (curr.getTime() - prev.getTime()) / 86400000;
    if (dayDiff < 4) return false;
    const [py, pw] = isoWeek(prev);
    const [cy, cw] = isoWeek(curr);
    return !(py === cy && pw === cw);
  });
}

interface CalendarProps {
  year: number;
  month: number;
  myDates: Set<string>;
  availability: Record<string, string[]>;
  members: string[];
  confirmedDates: Set<string>;
  conflictsByDate: Record<string, string[]>;
  onToggle: (iso: string) => void;
  onPrev: () => void;
  onNext: () => void;
}

function Calendar({ year, month, myDates, availability, members, confirmedDates, conflictsByDate, onToggle, onPrev, onNext }: CalendarProps) {
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date().toISOString().slice(0, 10);

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="calendar-wrap">
      <div className="cal-header">
        <button className="cal-nav-btn" onClick={onPrev}>›</button>
        <span className="cal-title">{HEBREW_MONTHS[month]} {year}</span>
        <button className="cal-nav-btn" onClick={onNext}>‹</button>
      </div>
      <div className="cal-grid">
        {HEBREW_DAYS_SHORT.map(d => (
          <div key={d} className="cal-day-header">{d}</div>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <div key={`e${i}`} className="cal-cell cal-empty" />;
          const iso = toISO(year, month, d);
          const past = iso < today;
          const count = members.filter(uid => (availability[uid] ?? []).includes(iso)).length;
          const isMine = myDates.has(iso);
          const isOverlap = count === members.length && members.length > 0;
          const hasOthers = count > 0;
          const isConfirmed = confirmedDates.has(iso);
          const conflicts = conflictsByDate[iso] ?? [];
          const hasConflict = isConfirmed && conflicts.length > 0;

          let cls = 'cal-cell';
          if (past) cls += ' cal-past';
          else if (hasConflict) cls += ' cal-conflict';
          else if (isConfirmed) cls += ' cal-confirmed';
          else if (isOverlap) cls += ' cal-overlap';
          else if (isMine) cls += ' cal-mine';
          else if (hasOthers) cls += ' cal-others';

          const badgeCount = hasConflict ? conflicts.length : (!past && count > 0 ? count : 0);
          const title = hasConflict
            ? `${conflicts.length} לא יכולים`
            : isOverlap ? 'כולם פנויים!'
            : count > 0 ? `${count}/${members.length} מסומן`
            : '';

          return (
            <button
              key={iso}
              className={cls}
              disabled={past}
              onClick={() => !past && onToggle(iso)}
              title={title}
            >
              {d}
              {badgeCount > 0 && <span className="cal-count">{badgeCount}</span>}
            </button>
          );
        })}
      </div>
      <div className="cal-legend">
        <span><span className="dot dot-mine" />שלי</span>
        <span><span className="dot dot-overlap" />כולם</span>
        <span><span className="dot dot-others" />אחרים</span>
        <span><span className="dot dot-confirmed" />אושר</span>
        <span><span className="dot dot-conflict" />קונפליקט</span>
      </div>
    </div>
  );
}

export default function ScheduleTab({ groupData, events, myUid }: Props) {
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [expandedEventId, setExpandedEventId] = useState<string | null>(events[0]?.id ?? null);

  if (events.length === 0) {
    return (
      <div className="empty-hint">
        <p>ההגרלה עוד לא בוצעה.</p>
        <p style={{ marginTop: '0.3rem' }}>לאחר הגרלת סדר האירוחים, לוח השנה יפתח.</p>
      </div>
    );
  }

  const sharedAvailability = groupData.sharedAvailability ?? {};
  const members = groupData.members;
  const myDates = new Set(sharedAvailability[myUid] ?? []);
  const overlapDates = getOverlap(sharedAvailability, members);
  const confirmedDates = new Set(events.map(e => e.confirmedDate).filter(Boolean) as string[]);

  const conflictsByDate: Record<string, string[]> = {};
  events.forEach(ev => {
    if (ev.confirmedDate && ev.conflicts?.length) {
      conflictsByDate[ev.confirmedDate] = ev.conflicts;
    }
  });

  async function toggleDate(iso: string) {
    const current = sharedAvailability[myUid] ?? [];
    const next = current.includes(iso)
      ? current.filter(d => d !== iso)
      : [...current, iso];
    await updateDoc(doc(db, 'groups', groupData.id), {
      [`sharedAvailability.${myUid}`]: next,
    });
  }

  async function confirmDate(event: EventData, iso: string) {
    if (!window.confirm(`לקבוע את ${formatDate(iso)} כתאריך האירוח?`)) return;
    await updateDoc(doc(db, 'events', event.id), {
      confirmedDate: iso,
      status: 'date_confirmed',
      conflicts: [],
    });
    if (groupData.status === 'forming') {
      await updateDoc(doc(db, 'groups', groupData.id), { status: 'active' });
    }
  }

  async function toggleConflict(event: EventData) {
    const current = event.conflicts ?? [];
    const next = current.includes(myUid)
      ? current.filter(u => u !== myUid)
      : [...current, myUid];
    await updateDoc(doc(db, 'events', event.id), { conflicts: next });
  }

  async function reschedule(event: EventData) {
    if (!window.confirm('לבטל את התאריך ולקבוע חדש?')) return;
    await updateDoc(doc(db, 'events', event.id), {
      confirmedDate: null,
      status: 'scheduling',
      conflicts: [],
    });
  }

  return (
    <div>
      <p className="info-text" style={{ marginBottom: '0.75rem' }}>
        סמן/י תאריכים שאת/ה פנוי/ה בחודש וחצי הקרוב. כשתאריך פנוי לכולם — הוא יסומן בירוק.
      </p>

      <Calendar
        year={calYear}
        month={calMonth}
        myDates={myDates}
        availability={sharedAvailability}
        members={members}
        confirmedDates={confirmedDates}
        conflictsByDate={conflictsByDate}
        onToggle={toggleDate}
        onPrev={() => {
          if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); }
          else setCalMonth(m => m - 1);
        }}
        onNext={() => {
          if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); }
          else setCalMonth(m => m + 1);
        }}
      />

      {/* Per-member summary */}
      <div className="card" style={{ marginTop: '0.75rem' }}>
        <div className="card-title">זמינות חברים</div>
        {members.map(uid => {
          const count = (sharedAvailability[uid] ?? []).length;
          const name = groupData.memberNames[uid] ?? uid;
          return (
            <div key={uid} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.25rem 0', fontSize: '0.88rem', borderBottom: '1px solid var(--bg3)' }}>
              <span>{name}{uid === myUid ? ' (אני)' : ''}</span>
              <span style={{ color: count > 0 ? 'var(--green)' : 'var(--text2)' }}>
                {count > 0 ? `${count} תאריכים` : 'לא סימן עדיין'}
              </span>
            </div>
          );
        })}
        {overlapDates.length > 0 && (
          <p style={{ fontSize: '0.82rem', color: 'var(--green)', marginTop: '0.5rem', fontWeight: 600 }}>
            ✓ {overlapDates.length} תאריכים שמתאימים לכולם
          </p>
        )}
      </div>

      {/* Event date picking */}
      <div style={{ marginTop: '0.75rem' }}>
        <div className="section-title" style={{ marginBottom: '0.5rem' }}>קביעת תאריכים לאירוחים</div>
        {events.map((event, idx) => {
          const hostUnit = event.hostUnit ?? [event.hostUid];
          const isMyEvent = hostUnit.includes(myUid);
          const hostName = hostUnit.map(uid => groupData.memberNames[uid] ?? uid).join(' + ');
          const prevEvent = idx > 0 ? events[idx - 1] : null;
          const validDates = isMyEvent && !event.confirmedDate
            ? getValidDates(overlapDates, prevEvent?.confirmedDate ?? null)
            : [];
          const isExpanded = expandedEventId === event.id;
          const eventConflicts = event.conflicts ?? [];
          const iConflict = eventConflicts.includes(myUid);

          return (
            <div key={event.id} className="event-card">
              <div
                className="event-card-header"
                onClick={() => setExpandedEventId(isExpanded ? null : event.id)}
              >
                <div>
                  <div className="event-host">
                    #{idx + 1} — {hostName} {isMyEvent && <span style={{ color: 'var(--accent)' }}>(אני)</span>}
                  </div>
                  <div className="event-order">{isExpanded ? '▲ סגור' : '▼ פתח'}</div>
                </div>
                <span className={`event-status-badge status-${event.status}`}>
                  {event.confirmedDate
                    ? eventConflicts.length > 0
                      ? `⚠️ ${event.confirmedDate.split('-').slice(1).reverse().join('/')}`
                      : `✅ ${event.confirmedDate.split('-').slice(1).reverse().join('/')}`
                    : '📅 תיאום'}
                </span>
              </div>

              {isExpanded && (
                <div className="event-card-body">
                  {event.confirmedDate ? (
                    <>
                      <div className="confirmed-date-box">
                        <div className="confirmed-date-label">תאריך האירוח</div>
                        <div className="confirmed-date-value">📅 {formatDate(event.confirmedDate)}</div>
                      </div>

                      {/* Conflict list visible to host */}
                      {isMyEvent && eventConflicts.length > 0 && (
                        <div className="conflict-list" style={{ marginTop: '0.75rem' }}>
                          {eventConflicts.map(uid => (
                            <span key={uid} className="conflict-name">
                              ⚠️ {groupData.memberNames[uid] ?? uid} לא יכול/ה
                            </span>
                          ))}
                          <button
                            className="btn-secondary"
                            style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}
                            onClick={() => reschedule(event)}
                          >
                            🔄 שנה תאריך
                          </button>
                        </div>
                      )}

                      {/* Non-host: conflict toggle */}
                      {!isMyEvent && (
                        <button
                          className={iConflict ? 'btn-secondary' : 'btn-danger'}
                          style={{ marginTop: '0.75rem', fontSize: '0.85rem', width: '100%' }}
                          onClick={() => toggleConflict(event)}
                        >
                          {iConflict ? '✅ אני יכול/ה בתאריך הזה' : '⚠️ אני לא יכול/ה בתאריך הזה'}
                        </button>
                      )}
                    </>
                  ) : isMyEvent ? (
                    validDates.length > 0 ? (
                      <>
                        <p className="info-text" style={{ marginBottom: '0.5rem' }}>
                          {idx === 0
                            ? 'בחר תאריך לאירוח שלך:'
                            : 'בחר תאריך (לפחות 4 ימים אחרי האירוח הקודם ולא באותו שבוע):'}
                        </p>
                        <div className="overlap-dates">
                          {validDates.slice(0, 12).map(iso => (
                            <button
                              key={iso}
                              className="overlap-date-btn"
                              onClick={() => confirmDate(event, iso)}
                            >
                              {formatDate(iso)} ← אשר
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="info-text">
                        {overlapDates.length === 0
                          ? 'אין עדיין תאריך שמתאים לכולם. המשיכו לסמן זמינות.'
                          : 'אין תאריכים תקינים (יש לבחור לפחות 4 ימים אחרי האירוח הקודם ולא באותו שבוע).'}
                      </p>
                    )
                  ) : (
                    <p className="info-text">ממתין ל-{hostName} לקבוע תאריך.</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
