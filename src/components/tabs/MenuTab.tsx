import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData, EventData, MenuItem, Invitation } from '../../types';

interface Props {
  groupData: GroupData;
  events: EventData[];
  myUid: string;
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}/${m}/${y}`;
}

function formatDateFull(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
  return `${d} ב${months[m - 1]} ${y}`;
}

function menuRevealDate(confirmedDate: string, days: number): string {
  const d = new Date(confirmedDate);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function isMenuVisible(event: EventData, isInHostUnit: boolean): boolean {
  if (isInHostUnit) return true;
  const days = event.menuRevealDays;
  if (days === 0) return true;
  if (!event.confirmedDate) return false;
  return new Date().toISOString().slice(0, 10) >= menuRevealDate(event.confirmedDate, days ?? 1);
}

const DEFAULT_COURSES = ['מנה ראשונה', 'מנה עיקרית', 'קינוח'];

// ── Invitation card ──────────────────────────────────────────────────────────

function InvitationCard({ event, hostName }: { event: EventData; hostName: string }) {
  if (!event.invitation && !event.confirmedDate) return null;
  const inv = event.invitation;
  if (!inv?.venue && !inv?.time && !inv?.notes) return null;
  return (
    <div className="invitation-card">
      <div className="invitation-card-eyebrow">✉️ הזמנה לארוחה</div>
      <div className="invitation-card-title">אצל {hostName}</div>
      {event.confirmedDate && (
        <div style={{ fontSize: '0.9rem', color: 'var(--gold)', marginBottom: '0.4rem' }}>
          {formatDateFull(event.confirmedDate)}
        </div>
      )}
      <div className="invitation-card-ornament">— ✦ —</div>
      {inv?.venue && (
        <div className="invitation-detail-row">
          <span className="invitation-detail-icon">📍</span>
          <span>{inv.venue}</span>
        </div>
      )}
      {inv?.time && (
        <div className="invitation-detail-row">
          <span className="invitation-detail-icon">🕗</span>
          <span>{inv.time}</span>
        </div>
      )}
      {inv?.notes && (
        <div className="invitation-detail-row">
          <span className="invitation-detail-icon">💬</span>
          <span style={{ whiteSpace: 'pre-line' }}>{inv.notes}</span>
        </div>
      )}
    </div>
  );
}

interface InvitationFormProps {
  event: EventData;
  onSave: (inv: Invitation) => Promise<void>;
  onCancel: () => void;
}

function InvitationForm({ event, onSave, onCancel }: InvitationFormProps) {
  const [venue, setVenue] = useState(event.invitation?.venue ?? '');
  const [time, setTime] = useState(event.invitation?.time ?? '');
  const [notes, setNotes] = useState(event.invitation?.notes ?? '');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    await onSave({ venue: venue.trim(), time: time.trim(), notes: notes.trim() });
    setSaving(false);
  }

  return (
    <div className="invitation-form">
      <div className="card-title">✉️ פרטי ההזמנה</div>
      <div className="form-group">
        <label className="form-label">📍 כתובת / מיקום</label>
        <input className="form-input" placeholder="רחוב ומספר, עיר" value={venue} onChange={e => setVenue(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label">🕗 שעת הגעה</label>
        <input className="form-input" type="time" value={time} onChange={e => setTime(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label">💬 הערות (קוד לבוש, מה להביא...)</label>
        <textarea className="form-input" placeholder="לדוגמה: לבוא עם בגדים נוחים, להביא בקבוק יין..." value={notes} onChange={e => setNotes(e.target.value)} rows={3} />
      </div>
      <div className="row">
        <button className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? '...' : '💾 שמור הזמנה'}
        </button>
        <button className="btn-secondary" onClick={onCancel}>ביטול</button>
      </div>
    </div>
  );
}

// ── Menu card ────────────────────────────────────────────────────────────────

function MenuCard({ event, hostName }: { event: EventData; hostName: string }) {
  if (!event.menu || event.menu.length === 0) return null;
  return (
    <div className="menu-card">
      <div className="menu-card-eyebrow">ארוחת ערב</div>
      <div className="menu-card-host">התפריט של {hostName}</div>
      {event.confirmedDate && (
        <div className="menu-card-date">{formatDate(event.confirmedDate)}</div>
      )}
      <div className="menu-card-ornament">✦ ✦ ✦</div>
      {event.menu.map((item, i) => (
        <div key={i} className="menu-course-block">
          <div className="menu-course-label">{item.course}</div>
          <div className="menu-course-ornament">— ❦ —</div>
          <div className="menu-dish-name">{item.dish}</div>
          {item.description && (
            <div className="menu-dish-desc">{item.description}</div>
          )}
        </div>
      ))}
      {event.menuNote && (
        <>
          <div className="menu-card-ornament" style={{ margin: '0.6rem 0 0.4rem' }}>· · ·</div>
          <div className="menu-card-note">💬 {event.menuNote}</div>
        </>
      )}
    </div>
  );
}

// ── Menu form ────────────────────────────────────────────────────────────────

const REVEAL_OPTIONS: { value: 0 | 1 | 7; label: string }[] = [
  { value: 0, label: 'מעכשיו (גלוי לכולם מיד)' },
  { value: 1, label: 'יום לפני האירוח' },
  { value: 7, label: 'שבוע לפני האירוח' },
];

interface MenuFormProps {
  event: EventData;
  onSave: (items: MenuItem[], note: string, revealDays: 0 | 1 | 7) => Promise<void>;
  onCancel: () => void;
}

function MenuForm({ event, onSave, onCancel }: MenuFormProps) {
  const [items, setItems] = useState<MenuItem[]>(
    event.menu?.length ? event.menu : DEFAULT_COURSES.map(c => ({ course: c, dish: '', description: '' }))
  );
  const [note, setNote] = useState(event.menuNote ?? '');
  const [revealDays, setRevealDays] = useState<0 | 1 | 7>(
    (event.menuRevealDays === 0 || event.menuRevealDays === 1 || event.menuRevealDays === 7)
      ? event.menuRevealDays
      : 1
  );
  const [saving, setSaving] = useState(false);

  function updateItem(i: number, field: keyof MenuItem, val: string) {
    setItems(prev => prev.map((it, j) => j === i ? { ...it, [field]: val } : it));
  }

  function addItem() {
    setItems(prev => [...prev, { course: '', dish: '', description: '' }]);
  }

  function removeItem(i: number) {
    setItems(prev => prev.filter((_, j) => j !== i));
  }

  async function handleSave() {
    const filled = items.filter(it => it.dish.trim());
    if (!filled.length) return;
    setSaving(true);
    await onSave(filled, note.trim(), revealDays as 0 | 1 | 7);
    setSaving(false);
  }

  return (
    <div className="menu-form">
      <div className="card-title">עדכן תפריט</div>
      <div className="form-group" style={{ marginBottom: '0.75rem' }}>
        <label className="form-label">👁 מתי האורחים יראו את התפריט?</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          {REVEAL_OPTIONS.map(opt => (
            <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="revealDays"
                value={opt.value}
                checked={revealDays === opt.value}
                onChange={() => setRevealDays(opt.value as 0 | 1 | 7)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>
      {items.map((item, i) => (
        <div key={i} className="menu-form-item">
          <div className="menu-form-row">
            <input
              className="form-input menu-form-course"
              placeholder="קורס"
              value={item.course}
              onChange={e => updateItem(i, 'course', e.target.value)}
            />
            <input
              className="form-input menu-form-dish"
              placeholder="שם המנה"
              value={item.dish}
              onChange={e => updateItem(i, 'dish', e.target.value)}
            />
            <button className="remove-btn" onClick={() => removeItem(i)}>✕</button>
          </div>
          <textarea
            className="form-input menu-form-desc"
            placeholder="תיאור המנה (לא חובה)"
            value={item.description ?? ''}
            onChange={e => updateItem(i, 'description', e.target.value)}
            rows={2}
          />
        </div>
      ))}

      <button className="add-course-btn" onClick={addItem}>+ הוסף מנה</button>

      <div className="form-group">
        <label className="form-label">הערה (אופציונלי)</label>
        <textarea
          className="form-input"
          placeholder="אלרגנים, בקשות מיוחדות..."
          value={note}
          onChange={e => setNote(e.target.value)}
          rows={2}
        />
      </div>

      <div className="row">
        <button className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? '...' : '💾 שמור תפריט'}
        </button>
        <button className="btn-secondary" onClick={onCancel}>ביטול</button>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function MenuTab({ groupData, events, myUid }: Props) {
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [editingInvitationId, setEditingInvitationId] = useState<string | null>(null);
  const [expandedOthers, setExpandedOthers] = useState<Set<string>>(new Set());
  const [collapsedMine, setCollapsedMine] = useState<Set<string>>(new Set());

  function toggleOther(id: string) {
    setExpandedOthers(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleMine(id: string) {
    setCollapsedMine(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  if (events.length === 0 && !groupData.menuEnabled) {
    return <p className="empty-hint">התפריטים יופיעו לאחר שהקבוצה תתחיל.</p>;
  }

  async function saveMenu(event: EventData, items: MenuItem[], note: string, revealDays: 0 | 1 | 7) {
    await updateDoc(doc(db, 'events', event.id), {
      menu: items,
      menuNote: note,
      menuUploadedAt: Date.now(),
      menuRevealDays: revealDays,
      status: event.status === 'date_confirmed' ? 'menu_uploaded' : event.status,
    });
    setEditingMenuId(null);
  }

  async function saveInvitation(event: EventData, inv: Invitation) {
    await updateDoc(doc(db, 'events', event.id), { invitation: inv });
    setEditingInvitationId(null);
  }

  const eventsWithHosts = events.map(ev => {
    const hostUnit = ev.hostUnit ?? [ev.hostUid];
    const hostName = hostUnit.map(uid => groupData.memberNames[uid] ?? uid).join(' + ');
    const isMyEvent = hostUnit.includes(myUid);
    return { ev, hostName, isMyEvent };
  });

  const myEvents = eventsWithHosts.filter(e => e.isMyEvent);
  const othersEvents = eventsWithHosts.filter(e => !e.isMyEvent);

  return (
    <div>
      {/* My events — collapsible */}
      {myEvents.map(({ ev, hostName }, idx) => {
        const isCollapsed = collapsedMine.has(ev.id);
        return (
        <div key={ev.id} className="event-card" style={{ borderColor: 'var(--accent)' }}>
          <div className="event-card-header" onClick={() => toggleMine(ev.id)}>
            <div>
              <div className="event-host">
                📤 הארוח שלך {myEvents.length > 1 ? `#${idx + 1}` : ''}
              </div>
              <div className="event-order">
                {ev.confirmedDate ? `📅 ${formatDate(ev.confirmedDate)}` : 'תאריך לא נקבע'}
                {' · '}
                {isCollapsed ? '▼ פתח' : '▲ סגור'}
              </div>
            </div>
            <span className={`event-status-badge status-${ev.status}`}>
              {ev.menu?.length ? '📋 תפריט' : '📝 ריק'}
            </span>
          </div>

          {!isCollapsed && (
          <div className="event-card-body">
          {/* Invitation (only after date confirmed) */}
          {ev.confirmedDate && (
            editingInvitationId === ev.id ? (
              <InvitationForm
                event={ev}
                onSave={inv => saveInvitation(ev, inv)}
                onCancel={() => setEditingInvitationId(null)}
              />
            ) : ev.invitation?.venue || ev.invitation?.time || ev.invitation?.notes ? (
              <>
                <InvitationCard event={ev} hostName={hostName} />
                <button className="btn-secondary" style={{ marginBottom: '0.75rem', fontSize: '0.82rem' }} onClick={() => setEditingInvitationId(ev.id)}>
                  ✏️ עדכן הזמנה
                </button>
              </>
            ) : (
              <button className="btn-secondary" style={{ marginBottom: '0.75rem' }} onClick={() => setEditingInvitationId(ev.id)}>
                ✉️ הוסף פרטי הזמנה (מיקום, שעה, הערות)
              </button>
            )
          )}

          {/* Menu */}
          {editingMenuId === ev.id ? (
            <MenuForm
              event={ev}
              onSave={(items, note, revealDays) => saveMenu(ev, items, note, revealDays)}
              onCancel={() => setEditingMenuId(null)}
            />
          ) : ev.menu?.length ? (
            <>
              <MenuCard event={ev} hostName={hostName} />
              <button className="btn-secondary" style={{ marginTop: '0.5rem' }} onClick={() => setEditingMenuId(ev.id)}>
                ✏️ עדכן תפריט
              </button>
            </>
          ) : (
            <button className="btn-primary" onClick={() => setEditingMenuId(ev.id)}>
              📝 הוסף תפריט
            </button>
          )}
          </div>
          )}
        </div>
        );
      })}

      {/* Others' events — collapsible toggle cards */}
      {othersEvents.length > 0 && (
        <>
          <div className="section-title" style={{ marginTop: '0.5rem' }}>תפריטי האירוחים</div>
          {othersEvents.map(({ ev, hostName }) => {
            const isOpen = expandedOthers.has(ev.id);
            const visible = isMenuVisible(ev, false);
            const hasInvitation = ev.invitation?.venue || ev.invitation?.time || ev.invitation?.notes;

            return (
              <div key={ev.id} className="event-card">
                <div className="event-card-header" onClick={() => toggleOther(ev.id)}>
                  <div>
                    <div className="event-host">{hostName}</div>
                    <div className="event-order">
                      {ev.confirmedDate ? `📅 ${formatDate(ev.confirmedDate)}` : 'תאריך לא נקבע'}
                      {' · '}
                      {isOpen ? '▲ סגור' : '▼ פתח'}
                    </div>
                  </div>
                  <span className={`event-status-badge status-${ev.status}`}>
                    {visible && ev.menu?.length ? '📋 תפריט' : visible ? '📋 ריק' : '🔒 נעול'}
                  </span>
                </div>
                {isOpen && (
                  <div className="event-card-body">
                    {hasInvitation && <InvitationCard event={ev} hostName={hostName} />}
                    {visible ? (
                      ev.menu?.length ? (
                        <MenuCard event={ev} hostName={hostName} />
                      ) : (
                        <div style={{ textAlign: 'center', color: 'var(--text2)', fontSize: '0.88rem', padding: '0.5rem 0' }}>
                          📋 {hostName} עדיין לא העלה/ה תפריט.
                        </div>
                      )
                    ) : (
                      <div style={{ textAlign: 'center', padding: '0.75rem 0' }}>
                        <div style={{ fontSize: '1.4rem', marginBottom: '0.25rem' }}>🔒</div>
                        <div style={{ fontSize: '1.2rem', letterSpacing: '0.15em', color: 'var(--text2)' }}>— ???</div>
                        {ev.confirmedDate && (ev.menuRevealDays ?? 1) !== 0 && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginTop: '0.25rem' }}>
                            יפורסם ב-{formatDate(menuRevealDate(ev.confirmedDate, ev.menuRevealDays ?? 1))}
                          </div>
                        )}
                        {!ev.confirmedDate && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginTop: '0.25rem' }}>
                            יפורסם לאחר קביעת תאריך
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {myEvents.length === 0 && othersEvents.length === 0 && (
        <p className="empty-hint">עדיין אין תפריטים.</p>
      )}
    </div>
  );
}
