import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { GroupData } from '../../types';

interface Props {
  groupData: GroupData;
  myUid: string;
}

export default function RulesTab({ groupData, myUid }: Props) {
  const isCreator = groupData.createdBy === myUid;
  const [editing, setEditing] = useState(false);
  const [rules, setRules] = useState<string[]>(groupData.rules);
  const [prize, setPrize] = useState(groupData.prize);
  const [saving, setSaving] = useState(false);
  const [newRule, setNewRule] = useState('');

  function addRule() {
    const r = newRule.trim();
    if (!r) return;
    setRules(prev => [...prev, r]);
    setNewRule('');
  }

  function removeRule(i: number) {
    setRules(prev => prev.filter((_, j) => j !== i));
  }

  async function saveChanges() {
    setSaving(true);
    await updateDoc(doc(db, 'groups', groupData.id), { rules, prize: prize.trim() });
    setSaving(false);
    setEditing(false);
  }

  function cancelEdit() {
    setRules(groupData.rules);
    setPrize(groupData.prize);
    setEditing(false);
  }

  if (editing && isCreator) {
    return (
      <div>
        <div className="card">
          <div className="card-title">✏️ עריכת חוקים</div>
          <div className="rules-edit">
            {rules.map((rule, i) => (
              <div key={i} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <textarea
                  value={rule}
                  onChange={e => setRules(prev => prev.map((r, j) => j === i ? e.target.value : r))}
                  rows={2}
                  style={{ flex: 1 }}
                />
                <button className="remove-btn" onClick={() => removeRule(i)}>✕</button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.5rem' }}>
              <input
                className="form-input"
                placeholder="הוסף חוק חדש..."
                value={newRule}
                onChange={e => setNewRule(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addRule()}
              />
              <button className="btn-secondary" onClick={addRule} style={{ whiteSpace: 'nowrap' }}>
                + הוסף
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">🏆 פרס</div>
          <input
            className="form-input"
            value={prize}
            onChange={e => setPrize(e.target.value)}
            placeholder="מה הפרס לזוכה?"
          />
        </div>

        <div className="row">
          <button className="btn-primary" onClick={saveChanges} disabled={saving}>
            {saving ? '...' : '💾 שמור'}
          </button>
          <button className="btn-secondary" onClick={cancelEdit}>ביטול</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Prize */}
      {groupData.prize && (
        <div className="card">
          <div className="prize-box">
            <div className="prize-emoji">🏆</div>
            <div className="prize-label">הפרס לזוכה</div>
            <div className="prize-value">{groupData.prize}</div>
          </div>
        </div>
      )}

      {/* Rules */}
      <div className="card">
        <div className="card-title">📜 חוקי המשחק</div>
        {groupData.rules.length > 0 ? (
          <div className="rules-list">
            {groupData.rules.map((rule, i) => (
              <div key={i} className="rule-item">
                <div className="rule-num">{i + 1}</div>
                <span>{rule}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="info-text">אין חוקים מוגדרים עדיין.</p>
        )}
      </div>

      {isCreator && (
        <button className="btn-secondary" style={{ width: '100%' }} onClick={() => setEditing(true)}>
          ✏️ ערוך חוקים ופרס
        </button>
      )}
    </div>
  );
}
