import { useState, useEffect, useRef } from 'react';
import {
  collection, onSnapshot, addDoc, orderBy, query, serverTimestamp, Timestamp
} from 'firebase/firestore';
import { db } from '../../firebase';
import { ChatMessage } from '../../types';

interface Props {
  groupId: string;
  myUid: string;
  myUsername: string;
}

interface FirestoreMsg {
  uid: string;
  username: string;
  text: string;
  timestamp: Timestamp | null;
}

export default function ChatTab({ groupId, myUid, myUsername }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'groups', groupId, 'messages'),
      orderBy('timestamp', 'asc')
    );
    return onSnapshot(q, snap => {
      const msgs: ChatMessage[] = snap.docs.map(d => {
        const data = d.data() as FirestoreMsg;
        return {
          id: d.id,
          uid: data.uid,
          username: data.username,
          text: data.text,
          timestamp: data.timestamp?.toMillis() ?? Date.now(),
        };
      });
      setMessages(msgs);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
  }, [groupId]);

  async function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setText('');
    try {
      await addDoc(collection(db, 'groups', groupId, 'messages'), {
        uid: myUid,
        username: myUsername,
        text: trimmed,
        timestamp: serverTimestamp(),
      });
    } finally {
      setSending(false);
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="chat-wrap">
      <div className="chat-messages">
        {messages.length === 0 && (
          <p className="empty-hint" style={{ padding: '1rem' }}>אין הודעות עדיין. היו ראשונים!</p>
        )}
        {messages.map(msg => {
          const mine = msg.uid === myUid;
          return (
            <div key={msg.id} className={`chat-msg ${mine ? 'mine' : 'theirs'}`}>
              {!mine && <div className="chat-msg-name">{msg.username}</div>}
              {msg.text}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input-row">
        <input
          className="chat-input"
          type="text"
          placeholder="כתוב הודעה..."
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={handleKey}
          maxLength={500}
          disabled={sending}
        />
        <button className="chat-send-btn" onClick={handleSend} disabled={!text.trim() || sending}>
          ➤
        </button>
      </div>
    </div>
  );
}
