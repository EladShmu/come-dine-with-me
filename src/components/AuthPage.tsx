import { useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

function toEmail(username: string) {
  return `${username.toLowerCase().trim()}@comedinewithme.local`;
}

function authErrorMsg(code: string): string {
  switch (code) {
    case 'auth/email-already-in-use': return 'שם משתמש תפוס. בחר שם אחר.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential': return 'שם משתמש או סיסמה שגויים.';
    case 'auth/weak-password': return 'הסיסמה חייבת להכיל לפחות 6 תווים.';
    case 'auth/too-many-requests': return 'יותר מדי ניסיונות. נסה שוב מאוחר יותר.';
    default: return 'שגיאה. נסה שוב.';
  }
}

interface Props {
  inviteCode?: string | null;
}

export default function AuthPage({ inviteCode }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSignup() {
    if (!username.trim() || password.length < 6) return;
    setLoading(true);
    setError('');
    try {
      const cred = await createUserWithEmailAndPassword(auth, toEmail(username), password);
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        username: username.trim(),
        usernameLower: username.trim().toLowerCase(),
        groups: [],
        createdAt: Date.now(),
      });
    } catch (e) {
      setError(authErrorMsg((e as { code?: string }).code ?? ''));
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin() {
    if (!username.trim() || !password) return;
    setLoading(true);
    setError('');
    try {
      await signInWithEmailAndPassword(auth, toEmail(username), password);
    } catch (e) {
      setError(authErrorMsg((e as { code?: string }).code ?? ''));
    } finally {
      setLoading(false);
    }
  }

  function switchMode(m: 'login' | 'signup') { setMode(m); setError(''); }

  const canSubmit = username.trim().length > 0 && password.length >= 6 && !loading;

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">🍽️</div>
        <h1>בואו לאכול איתי</h1>
        {inviteCode
          ? <p>🔗 הוזמנת להצטרף לקבוצה! התחבר/י כדי לקבל את ההזמנה.</p>
          : <p>משחק הארוחות של החברים</p>
        }

        <div className="auth-toggle">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>כניסה</button>
          <button className={mode === 'signup' ? 'active' : ''} onClick={() => switchMode('signup')}>הרשמה</button>
        </div>

        <input
          type="text"
          placeholder="שם משתמש"
          value={username}
          onChange={e => setUsername(e.target.value)}
          autoFocus
          autoComplete="username"
        />
        <input
          type="password"
          placeholder="סיסמה (לפחות 6 תווים)"
          value={password}
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && canSubmit && (mode === 'login' ? handleLogin() : handleSignup())}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        />

        {error && <p className="auth-error">{error}</p>}

        <button className="btn-primary" onClick={mode === 'login' ? handleLogin : handleSignup} disabled={!canSubmit}>
          {loading ? '...' : mode === 'login' ? 'כניסה ←' : 'הרשמה ←'}
        </button>
      </div>
    </div>
  );
}
