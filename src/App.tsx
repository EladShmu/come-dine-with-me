import { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, onSnapshot, getDoc, collection, query, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import { UserData, GroupData, EventData, GroupStatus } from './types';

interface GroupMeta { name: string; status: GroupStatus; }
const STATUS_CHIP_LABELS: Record<GroupStatus, string> = { forming: 'מתגבשת', active: 'פעילה', completed: 'הסתיימה' };
import AuthPage from './components/AuthPage';
import GroupSetup from './components/GroupSetup';
import GroupPage from './components/GroupPage';
import ProfileSetupPage from './components/ProfileSetupPage';
import ProfilePage from './components/ProfilePage';
import FeedPage from './components/FeedPage';
import SearchPage from './components/SearchPage';

type MainTab = 'feed' | 'groups' | 'search';

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [groupData, setGroupData] = useState<GroupData | null>(null);
  const [events, setEvents] = useState<EventData[]>([]);
  const [memberDataMap, setMemberDataMap] = useState<Record<string, UserData>>({});
  const [groupMeta, setGroupMeta] = useState<Record<string, GroupMeta>>({});
  const [showSetup, setShowSetup] = useState(false);
  const [setupTab, setSetupTab] = useState<'create' | 'join' | 'browse'>('create');
  const [showProfile, setShowProfile] = useState(false);
  const [mainTab, setMainTab] = useState<MainTab>('groups');
  const [inviteCode, setInviteCode] = useState(() => new URLSearchParams(window.location.search).get('join'));

  useEffect(() => {
    return onAuthStateChanged(auth, user => {
      setAuthUser(user);
      setAuthLoading(false);
      if (!user) {
        setUserData(null);
        setGroupData(null);
        setEvents([]);
        setMemberDataMap({});
      }
    });
  }, []);

  useEffect(() => {
    if (!authUser) return;
    return onSnapshot(doc(db, 'users', authUser.uid), snap => {
      if (snap.exists()) {
        const data = snap.data() as UserData;
        setUserData(data);
        setSelectedGroupId(prev => prev ?? (data.groups[0] ?? null));
      }
    });
  }, [authUser]);

  useEffect(() => {
    if (!userData?.groups?.length) return;
    userData.groups.forEach(async gid => {
      if (groupMeta[gid]) return;
      const snap = await getDoc(doc(db, 'groups', gid));
      if (snap.exists()) {
        const g = snap.data() as GroupData;
        setGroupMeta(prev => ({ ...prev, [gid]: { name: g.name, status: g.status } }));
      }
    });
  }, [userData?.groups?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedGroupId) return;
    setGroupData(null);
    setEvents([]);
    setMemberDataMap({});
    return onSnapshot(doc(db, 'groups', selectedGroupId), snap => {
      if (snap.exists()) {
        const data = snap.data() as GroupData;
        setGroupData(data);
        setGroupMeta(prev => ({ ...prev, [selectedGroupId]: { name: data.name, status: data.status } }));
      }
    });
  }, [selectedGroupId]);

  useEffect(() => {
    if (!selectedGroupId) return;
    const q = query(collection(db, 'events'), where('groupId', '==', selectedGroupId));
    return onSnapshot(q, snap => {
      const evs = snap.docs.map(d => d.data() as EventData);
      evs.sort((a, b) => a.orderIndex - b.orderIndex);
      setEvents(evs);
    });
  }, [selectedGroupId]);

  useEffect(() => {
    if (!groupData?.members?.length) return;
    const unsubs = groupData.members.map(uid =>
      onSnapshot(doc(db, 'users', uid), snap => {
        if (snap.exists()) setMemberDataMap(prev => ({ ...prev, [uid]: snap.data() as UserData }));
      })
    );
    return () => unsubs.forEach(u => u());
  }, [groupData?.members?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleGroupJoined(gid: string) {
    setSelectedGroupId(gid);
    setShowSetup(false);
    setInviteCode(null);
    window.history.replaceState({}, '', '/');
  }

  function handleLeaveGroup(gid: string) {
    if (!userData) return;
    const remaining = userData.groups.filter(g => g !== gid);
    if (selectedGroupId === gid) setSelectedGroupId(remaining[0] ?? null);
  }

  // ── Loading / auth gates ──────────────────────────────────────────────────

  if (authLoading) return <div className="loading-screen">🍽️</div>;
  if (!authUser) return <AuthPage inviteCode={inviteCode} />;
  if (!userData) return <div className="loading-screen">⏳</div>;

  // Post-registration profile setup gate
  if (userData.dietary === undefined) {
    return (
      <ProfileSetupPage
        uid={authUser.uid}
        username={userData.nickname || userData.username}
        onDone={() => {}}
      />
    );
  }

  if (showSetup || (inviteCode && !userData.groups.length)) {
    return (
      <GroupSetup
        uid={authUser.uid}
        username={userData.nickname || userData.username}
        initialInviteCode={inviteCode ?? undefined}
        initialTab={inviteCode ? 'join' : setupTab}
        onJoined={handleGroupJoined}
        onBack={userData.groups.length > 0 ? () => setShowSetup(false) : undefined}
      />
    );
  }

  if (inviteCode && !userData.groups.includes(selectedGroupId ?? '')) {
    return (
      <GroupSetup
        uid={authUser.uid}
        username={userData.nickname || userData.username}
        initialInviteCode={inviteCode}
        initialTab="join"
        onJoined={handleGroupJoined}
        onBack={() => { setInviteCode(null); window.history.replaceState({}, '', '/'); }}
      />
    );
  }

  // ── Main app shell ────────────────────────────────────────────────────────

  const myDisplayName = userData.nickname || userData.username;

  return (
    <div className="app">
      <header className="app-header">
        <span className="logo"><span className="logo-emoji">🍽️</span> בואו לאכול איתי</span>
        <div className="header-right">
          <button
            className={`avatar-header-btn${showProfile ? ' active' : ''}`}
            title={myDisplayName}
            onClick={() => { setShowProfile(v => !v); }}
          >
            {userData.avatar || myDisplayName[0].toUpperCase()}
          </button>
          <button className="logout-btn" onClick={() => signOut(auth)} title="התנתק">⇦</button>
        </div>
      </header>

      {/* Top navigation */}
      <nav className="top-nav">
        <button
          className={`top-nav-btn${mainTab === 'feed' && !showProfile ? ' active' : ''}`}
          onClick={() => { setShowProfile(false); setMainTab('feed'); }}
        >
          🍽️ פיד
        </button>
        <button
          className={`top-nav-btn${mainTab === 'groups' && !showProfile ? ' active' : ''}`}
          onClick={() => { setShowProfile(false); setMainTab('groups'); }}
        >
          👥 קבוצות
        </button>
        <button
          className={`top-nav-btn${mainTab === 'search' && !showProfile ? ' active' : ''}`}
          onClick={() => { setShowProfile(false); setMainTab('search'); }}
        >
          🔍 חיפוש
        </button>
      </nav>

      <main className="main-content">
        {showProfile ? (
          <ProfilePage
            uid={authUser.uid}
            userData={userData}
            onClose={() => setShowProfile(false)}
          />
        ) : mainTab === 'feed' ? (
          <FeedPage myUid={authUser.uid} userData={userData} />
        ) : mainTab === 'search' ? (
          <SearchPage myUid={authUser.uid} userData={userData} />
        ) : (
          /* Groups tab */
          userData.groups.length === 0 && !selectedGroupId ? (
            <div className="welcome-banner">
              <div className="welcome-banner-icon">🍽️</div>
              <h2>ברוך הבא!</h2>
              <p>בחר כיצד להתחיל:</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxWidth: 280, width: '100%' }}>
                <button className="btn-primary" onClick={() => { setSetupTab('create'); setShowSetup(true); }}>
                  ➕ צור קבוצה חדשה
                </button>
                <button className="btn-secondary" onClick={() => { setSetupTab('join'); setShowSetup(true); }}>
                  🔑 הצטרף עם קוד
                </button>
                <button className="btn-secondary" onClick={() => { setSetupTab('browse'); setShowSetup(true); }}>
                  🔍 מצא קבוצה פתוחה
                </button>
              </div>
            </div>
          ) : (
            <>
              {userData.groups.length > 0 && (
                <div className="group-selector">
                  {userData.groups.map(gid => {
                    const meta = groupMeta[gid];
                    return (
                      <button
                        key={gid}
                        className={`group-chip ${gid === selectedGroupId ? 'active' : ''}`}
                        onClick={() => setSelectedGroupId(gid)}
                      >
                        {meta?.name ?? gid}
                        {meta?.status && (
                          <span className="group-chip-status">{STATUS_CHIP_LABELS[meta.status]}</span>
                        )}
                      </button>
                    );
                  })}
                  <button className="group-chip group-chip-add" onClick={() => { setSetupTab('create'); setShowSetup(true); }}>+ הצטרף / צור</button>
                </div>
              )}

              {groupData ? (
                <GroupPage
                  groupData={groupData}
                  events={events}
                  memberDataMap={memberDataMap}
                  myUid={authUser.uid}
                  myUsername={myDisplayName}
                  onLeave={() => handleLeaveGroup(selectedGroupId!)}
                  onAddGroup={() => setShowSetup(true)}
                />
              ) : (
                <p className="empty-hint">טוען קבוצה...</p>
              )}
            </>
          )
        )}
      </main>
    </div>
  );
}
