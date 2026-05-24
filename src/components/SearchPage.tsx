import { useState, useEffect, useRef } from 'react';
import { collection, query, where, getDocs, limit, updateDoc, doc, arrayUnion } from 'firebase/firestore';
import { db } from '../firebase';
import { UserData, GroupData } from '../types';
import UserProfile from './UserProfile';

interface Props {
  myUid: string;
  userData: UserData;
}

interface GroupResult {
  id: string;
  name: string;
  type: string;
  memberCount: number;
  maxParticipants: number;
  joinRequests: string[];
}

export default function SearchPage({ myUid, userData }: Props) {
  const [searchText, setSearchText] = useState('');
  const [userResults, setUserResults] = useState<UserData[]>([]);
  const [openGroups, setOpenGroups] = useState<GroupResult[]>([]);
  const [viewingUid, setViewingUid] = useState<string | null>(null);
  const [sentRequests, setSentRequests] = useState<string[]>([]);
  const [requestedGroups, setRequestedGroups] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load open groups on mount
  useEffect(() => {
    getDocs(query(collection(db, 'groups'), where('isOpen', '==', true), limit(20))).then(snap => {
      setOpenGroups(snap.docs.map(d => {
        const data = d.data() as GroupData;
        return {
          id: d.id,
          name: data.name,
          type: data.type,
          memberCount: data.members.length,
          maxParticipants: data.maxParticipants,
          joinRequests: data.joinRequests ?? [],
        };
      }));
    });
  }, []);

  // Debounced user search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = searchText.trim().toLowerCase();
    if (q.length < 2) { setUserResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      const snap = await getDocs(query(
        collection(db, 'users'),
        where('usernameLower', '>=', q),
        where('usernameLower', '<=', q + ''),
        limit(15),
      ));
      setUserResults(
        snap.docs
          .map(d => d.data() as UserData)
          .filter(u => u.uid !== myUid),
      );
    }, 300);
  }, [searchText, myUid]);

  async function requestJoinGroup(groupId: string) {
    await updateDoc(doc(db, 'groups', groupId), { joinRequests: arrayUnion(myUid) });
    setRequestedGroups(prev => [...prev, groupId]);
  }

  if (viewingUid) {
    return (
      <UserProfile
        targetUid={viewingUid}
        myUid={myUid}
        myFriends={userData.friends ?? []}
        mySentRequests={sentRequests}
        onBack={() => setViewingUid(null)}
        onRequestSent={() => setSentRequests(prev => [...prev, viewingUid])}
      />
    );
  }

  const myGroups = userData.groups ?? [];

  return (
    <div>
      {/* Search input */}
      <div className="search-input-wrap">
        <span className="search-input-icon">🔍</span>
        <input
          className="search-input"
          placeholder="חפש משתמש לפי שם..."
          value={searchText}
          onChange={e => setSearchText(e.target.value)}
          autoComplete="off"
        />
      </div>

      {/* User results */}
      {searchText.trim().length >= 2 && (
        <>
          <div className="section-title">משתמשים</div>
          {userResults.length === 0 ? (
            <p className="empty-hint" style={{ marginTop: '0.5rem' }}>לא נמצאו משתמשים.</p>
          ) : userResults.map(u => {
            const isFriend = (userData.friends ?? []).includes(u.uid);
            const sent = sentRequests.includes(u.uid);
            return (
              <div key={u.uid} className="user-result-card" onClick={() => setViewingUid(u.uid)} style={{ cursor: 'pointer' }}>
                <div className="post-avatar" style={{ fontSize: '1.3rem', flexShrink: 0 }}>
                  {u.avatar || u.username[0].toUpperCase()}
                </div>
                <div className="result-card-info">
                  <div className="result-card-name">{u.username}</div>
                  {u.bio && <div className="result-card-sub">{u.bio}</div>}
                </div>
                {isFriend ? (
                  <span className="btn-sm-outline" style={{ pointerEvents: 'none' }}>✅ חבר</span>
                ) : sent ? (
                  <span className="btn-sm-outline" style={{ pointerEvents: 'none', opacity: 0.6 }}>⏳ נשלח</span>
                ) : (
                  <button
                    className="btn-sm-outline"
                    onClick={e => {
                      e.stopPropagation();
                      updateDoc(doc(db, 'users', u.uid), { friendRequests: arrayUnion(myUid) });
                      setSentRequests(prev => [...prev, u.uid]);
                    }}
                  >
                    👋 הוסף
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}

      {/* Open groups */}
      <div className="section-title" style={{ marginTop: searchText.trim().length >= 2 ? '1.25rem' : '0' }}>
        קבוצות פתוחות להצטרפות
      </div>
      {openGroups.length === 0 ? (
        <p className="empty-hint" style={{ marginTop: '0.5rem' }}>אין קבוצות פתוחות כרגע.</p>
      ) : openGroups.map(g => {
        const alreadyMember = myGroups.includes(g.id);
        const alreadyRequested = requestedGroups.includes(g.id) || g.joinRequests.includes(myUid);
        const full = g.memberCount >= g.maxParticipants;
        return (
          <div key={g.id} className="group-result-card">
            <div className="result-card-info">
              <div className="result-card-name">{g.name}</div>
              <div className="result-card-sub">
                {g.memberCount}/{g.maxParticipants} חברים · {g.type === 'singles' ? 'יחידים' : g.type === 'couples' ? 'זוגות' : 'שלשות'}
              </div>
            </div>
            {alreadyMember ? (
              <span className="btn-sm-outline" style={{ pointerEvents: 'none' }}>כבר חבר</span>
            ) : alreadyRequested ? (
              <span className="btn-sm-outline" style={{ pointerEvents: 'none', opacity: 0.6 }}>⏳ ממתין</span>
            ) : full ? (
              <span className="btn-sm-outline" style={{ pointerEvents: 'none', opacity: 0.5 }}>מלאה</span>
            ) : (
              <button className="btn-sm-outline" onClick={() => requestJoinGroup(g.id)}>
                בקש כניסה
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
