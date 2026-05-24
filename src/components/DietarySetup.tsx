import { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DietaryTag, DIETARY_LABELS, ALL_DIETARY_TAGS } from '../types';

interface EditorProps {
  current: DietaryTag[];
  onSave: (tags: DietaryTag[]) => Promise<void>;
  saveLabel?: string;
}

export function DietaryEditor({ current, onSave, saveLabel = '💾 שמור' }: EditorProps) {
  const [selected, setSelected] = useState<Set<DietaryTag>>(
    new Set(current.length > 0 ? current : ['everything'])
  );
  const [saving, setSaving] = useState(false);

  function toggle(tag: DietaryTag) {
    setSelected(prev => {
      const next = new Set(prev);
      if (tag === 'everything') return new Set<DietaryTag>(['everything']);
      next.delete('everything');
      if (next.has(tag)) { next.delete(tag); } else { next.add(tag); }
      if (next.size === 0) next.add('everything');
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    await onSave([...selected]);
    setSaving(false);
  }

  return (
    <>
      <div className="dietary-grid">
        {ALL_DIETARY_TAGS.map(tag => {
          const { emoji, label } = DIETARY_LABELS[tag];
          return (
            <button
              key={tag}
              className={`dietary-btn${selected.has(tag) ? ' selected' : ''}`}
              onClick={() => toggle(tag)}
            >
              <span className="dietary-emoji">{emoji}</span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <button className="btn-primary" onClick={handleSave} disabled={saving} style={{ marginTop: '0.5rem' }}>
        {saving ? '...' : saveLabel}
      </button>
    </>
  );
}

interface SetupProps {
  uid: string;
  onDone: () => void;
}

export default function DietarySetup({ uid, onDone }: SetupProps) {
  async function save(tags: DietaryTag[]) {
    await updateDoc(doc(db, 'users', uid), { dietary: tags });
    onDone();
  }

  return (
    <div className="setup-page">
      <div className="setup-card">
        <div style={{ textAlign: 'center', fontSize: '2.5rem' }}>🥗</div>
        <h2>העדפות אכילה</h2>
        <p style={{ color: 'var(--text2)', fontSize: '0.88rem', textAlign: 'center' }}>
          יוצג ליד שמך בחברי הקבוצה.
        </p>
        <DietaryEditor current={[]} onSave={save} saveLabel="שמור והמשך ←" />
      </div>
    </div>
  );
}
