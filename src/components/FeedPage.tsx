import { useState, useEffect } from 'react';
import { collection, query, orderBy, limit, onSnapshot, addDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { UserData, Post } from '../types';

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'עכשיו';
  if (m < 60) return `לפני ${m} דק'`;
  const h = Math.floor(m / 60);
  if (h < 24) return `לפני ${h} שע'`;
  const d = Math.floor(h / 24);
  return `לפני ${d} ימים`;
}

interface Props {
  myUid: string;
  userData: UserData;
}

export default function FeedPage({ myUid, userData }: Props) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedTab, setFeedTab] = useState<'global' | 'friends'>('global');

  useEffect(() => {
    const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(50));
    return onSnapshot(q, snap => {
      setPosts(snap.docs.map(d => ({ id: d.id, ...d.data() } as Post)));
    });
  }, []);

  async function handlePost() {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    await addDoc(collection(db, 'posts'), {
      uid: myUid,
      username: userData.nickname || userData.username,
      avatar: userData.avatar ?? '',
      text: trimmed,
      createdAt: Date.now(),
    });
    setText('');
    setSending(false);
  }

  const friends = userData.friends ?? [];
  const visiblePosts = feedTab === 'friends'
    ? posts.filter(p => p.uid === myUid || friends.includes(p.uid))
    : posts;

  return (
    <div>
      {/* Compose box */}
      <div className="feed-compose">
        <div className="feed-compose-avatar">
          {userData.avatar || (userData.nickname || userData.username)[0].toUpperCase()}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <textarea
            className="feed-compose-textarea"
            placeholder="שתף/י את כולם בארוחה שלך..."
            value={text}
            onChange={e => setText(e.target.value)}
            rows={2}
            maxLength={500}
          />
          <button
            className="feed-compose-send"
            onClick={handlePost}
            disabled={!text.trim() || sending}
            style={{ alignSelf: 'flex-end' }}
          >
            {sending ? '...' : 'פרסם ←'}
          </button>
        </div>
      </div>

      {/* Tab selector */}
      <div className="feed-tabs">
        <button
          className={`feed-tab-btn${feedTab === 'global' ? ' active' : ''}`}
          onClick={() => setFeedTab('global')}
        >
          🌍 גלובלי
        </button>
        <button
          className={`feed-tab-btn${feedTab === 'friends' ? ' active' : ''}`}
          onClick={() => setFeedTab('friends')}
        >
          👥 חברים
        </button>
      </div>

      {/* Feed */}
      {visiblePosts.length === 0 && feedTab === 'global' && (
        <p className="empty-hint">עדיין אין פוסטים. היה/י הראשון/ה לשתף!</p>
      )}
      {visiblePosts.length === 0 && feedTab === 'friends' && (
        <p className="empty-hint">
          {friends.length === 0
            ? 'עוד אין חברים. חפש משתמשים בעמוד החיפוש.'
            : 'עדיין אין פוסטים מחברים.'}
        </p>
      )}
      {visiblePosts.map(post => (
        <div key={post.id} className="post-card">
          <div className="post-card-header">
            <div className="post-avatar">
              {post.avatar || post.username[0].toUpperCase()}
            </div>
            <span className="post-username">{post.username}</span>
            <span className="post-time">{relativeTime(post.createdAt)}</span>
          </div>
          <div className="post-text">{post.text}</div>
        </div>
      ))}
    </div>
  );
}
