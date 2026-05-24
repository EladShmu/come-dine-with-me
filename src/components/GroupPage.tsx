import { useState } from 'react';
import { doc, updateDoc, deleteDoc, arrayRemove, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { GroupData, EventData, UserData } from '../types';
import OverviewTab from './tabs/OverviewTab';
import ScheduleTab from './tabs/ScheduleTab';
import MenuTab from './tabs/MenuTab';
import ScoresTab from './tabs/ScoresTab';
import ChatTab from './tabs/ChatTab';
import RulesTab from './tabs/RulesTab';
import AdminTab from './tabs/AdminTab';

type Tab = 'overview' | 'schedule' | 'menu' | 'scores' | 'chat' | 'rules' | 'admin';

interface Props {
  groupData: GroupData;
  events: EventData[];
  memberDataMap: Record<string, UserData>;
  myUid: string;
  myUsername: string;
  onLeave: () => void;
  onAddGroup: () => void;
}

const STATUS_LABELS = { forming: 'מתגבשת', active: 'פעילה', completed: 'הסתיימה' };

export default function GroupPage({ groupData, events, memberDataMap, myUid, myUsername, onLeave }: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isCreator = groupData.createdBy === myUid;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: '👥 קבוצה' },
    { id: 'schedule', label: '📅 לוח שנה' },
    { id: 'menu', label: '🍴 תפריטים' },
    { id: 'scores', label: '⭐ ציונים' },
    { id: 'chat', label: '💬 צ\'אט' },
    { id: 'rules', label: '📜 חוקים' },
    ...(isCreator ? [{ id: 'admin' as Tab, label: '⚙️ מנהל' }] : []),
  ];

  async function handleLeave() {
    if (!window.confirm('לעזוב את הקבוצה?')) return;
    setLeaving(true);
    try {
      const updates: Record<string, unknown> = {
        members: arrayRemove(myUid),
        [`memberNames.${myUid}`]: deleteField(),
      };
      // Transfer admin if creator is leaving
      if (isCreator) {
        const nextAdmin = groupData.members.find(uid => uid !== myUid);
        if (nextAdmin) updates.createdBy = nextAdmin;
      }
      await updateDoc(doc(db, 'groups', groupData.id), updates);
      await updateDoc(doc(db, 'users', myUid), { groups: arrayRemove(groupData.id) });
      onLeave();
    } finally {
      setLeaving(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm('למחוק את הקבוצה לגמרי? פעולה זו אינה הפיכה.')) return;
    setDeleting(true);
    try {
      // Remove group from all members' userData
      await Promise.all(
        groupData.members.map(uid =>
          updateDoc(doc(db, 'users', uid), { groups: arrayRemove(groupData.id) })
        )
      );
      // Delete all events
      await Promise.all(events.map(ev => deleteDoc(doc(db, 'events', ev.id))));
      // Delete the group doc
      await deleteDoc(doc(db, 'groups', groupData.id));
      onLeave();
    } finally {
      setDeleting(false);
    }
  }

  const statusLabel = STATUS_LABELS[groupData.status];

  const today = new Date().toISOString().slice(0, 10);
  const nextEvent = [...events]
    .filter(e => e.confirmedDate && e.confirmedDate >= today)
    .sort((a, b) => a.confirmedDate!.localeCompare(b.confirmedDate!))[0];

  return (
    <>
      <div className="group-header">
        <div>
          <div className="group-title">{groupData.name}</div>
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          <span className={`group-badge badge-${groupData.status}`}>{statusLabel}</span>
          {nextEvent?.confirmedDate && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text2)', fontWeight: 500 }}>
              📅 {nextEvent.confirmedDate.split('-').slice(1).reverse().join('/')}
            </span>
          )}
          {isCreator && (
            <button
              className="btn-secondary"
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', color: 'var(--red)', borderColor: 'var(--red)' }}
              onClick={handleDelete}
              disabled={deleting}
              title="מחק קבוצה"
            >
              🗑️
            </button>
          )}
          <button
            className="btn-secondary"
            style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem' }}
            onClick={handleLeave}
            disabled={leaving}
          >
            🚪
          </button>
        </div>
      </div>

      <div className="tab-bar">
        {tabs.map(t => (
          <button
            key={t.id}
            className={`tab-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <OverviewTab groupData={groupData} events={events} memberDataMap={memberDataMap} myUid={myUid} />
      )}
      {tab === 'schedule' && (
        <ScheduleTab groupData={groupData} events={events} myUid={myUid} memberDataMap={memberDataMap} />
      )}
      {tab === 'menu' && (
        <MenuTab groupData={groupData} events={events} myUid={myUid} />
      )}
      {tab === 'scores' && (
        <ScoresTab groupData={groupData} events={events} myUid={myUid} memberDataMap={memberDataMap} />
      )}
      {tab === 'chat' && (
        <ChatTab groupId={groupData.id} myUid={myUid} myUsername={myUsername} />
      )}
      {tab === 'rules' && (
        <RulesTab groupData={groupData} myUid={myUid} />
      )}
      {tab === 'admin' && isCreator && (
        <AdminTab groupData={groupData} events={events} memberDataMap={memberDataMap} myUid={myUid} />
      )}
    </>
  );
}
