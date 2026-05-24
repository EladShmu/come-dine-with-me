/**
 * Simulation seed script — creates 6 users and a full couples game.
 *
 * Prerequisites:
 *   npm install firebase-admin --save-dev
 *   Download service account from Firebase Console →
 *     Project Settings → Service Accounts → Generate New Private Key
 *   Save as: serviceAccountKey.json in project root
 *
 * Run:
 *   node scripts/seedSimulation.mjs
 */

import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const serviceAccount = JSON.parse(
  readFileSync(join(__dirname, '..', 'serviceAccountKey.json'), 'utf8')
);

initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth();
const db = getFirestore();

const PASSWORD = 'Test1234!';
const GROUP_NAME = 'ZXC המשחק';
const USERNAMES = ['Z1', 'Z2', 'X1', 'X2', 'C1', 'C2'];
const AVATARS = { Z1: '👑', Z2: '🧑', X1: '😎', X2: '🙂', C1: '🎉', C2: '🌟' };

const DEFAULT_RULES = [
  'ניתן להגיש עד 3 מנות (ראשונה, עיקרית, קינוח)',
  'יש לכבד מגבלות תזונה',
  'הסדר נקבע בהגרלה',
];

function randomCode(len = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function getOrCreateUser(username) {
  const email = `${username.toLowerCase()}@comedinewithme.local`;
  let uid;
  try {
    const user = await auth.createUser({ email, password: PASSWORD, displayName: username });
    uid = user.uid;
    console.log(`  ✓ Created ${username} (${uid})`);
  } catch (e) {
    if (e.code === 'auth/email-already-exists') {
      const user = await auth.getUserByEmail(email);
      uid = user.uid;
      await auth.updateUser(uid, { password: PASSWORD });
      console.log(`  ⟳ ${username} already exists (${uid})`);
    } else {
      throw e;
    }
  }
  await db.doc(`users/${uid}`).set({
    username,
    usernameLower: username.toLowerCase(),
    nickname: username,
    avatar: AVATARS[username] ?? '🧑',
    bio: `משתמש סימולציה`,
    foodNotes: '',
    dietary: [],
    friends: [],
    friendRequests: [],
    groups: [],
  });
  return { uid, username, email };
}

// ── Main ──────────────────────────────────────────────────────────────────────

console.log('═══ Simulation: ZXC המשחק ═══\n');

// 1. Create users
console.log('1. Creating users...');
const users = {};
for (const username of USERNAMES) {
  users[username] = await getOrCreateUser(username);
}
const { Z1: z1, Z2: z2, X1: x1, X2: x2, C1: c1, C2: c2 } = users;

// 2. Z1 creates group
console.log('\n2. Z1 creates group "ZXC המשחק" (couples, 3 pairs, open)...');
const groupRef = db.collection('groups').doc();
const groupId = groupRef.id;
const inviteCode = randomCode();

await groupRef.set({
  id: groupId,
  name: GROUP_NAME,
  nameLower: GROUP_NAME.toLowerCase(),
  type: 'couples',
  maxParticipants: 6,
  createdBy: z1.uid,
  createdAt: Date.now(),
  isOpen: true,
  isLocked: false,
  status: 'forming',
  members: [z1.uid],
  memberNames: { [z1.uid]: 'Z1' },
  hostingOrder: [],
  units: [],
  rules: DEFAULT_RULES,
  prize: 'ארוחת ערב בחוץ 🏆',
  inviteCode,
  resultsRevealed: false,
  revealIndex: -1,
  joinRequests: [],
  seenLottery: [],
});
await db.doc(`users/${z1.uid}`).update({ groups: FieldValue.arrayUnion(groupId) });
console.log(`  ✓ Group ID: ${groupId}  |  Invite code: ${inviteCode}`);

// 3. Z2 joins via invite code
console.log('\n3. Z2 joins via invite code...');
await groupRef.update({
  members: FieldValue.arrayUnion(z2.uid),
  [`memberNames.${z2.uid}`]: 'Z2',
});
await db.doc(`users/${z2.uid}`).update({ groups: FieldValue.arrayUnion(groupId) });
console.log('  ✓ Z2 joined');

// 4. X1, X2 via join request → Z1 approves
console.log('\n4. X1, X2 submit join requests → Z1 approves...');
await groupRef.update({ joinRequests: FieldValue.arrayUnion(x1.uid, x2.uid) });
await groupRef.update({
  members: FieldValue.arrayUnion(x1.uid, x2.uid),
  [`memberNames.${x1.uid}`]: 'X1',
  [`memberNames.${x2.uid}`]: 'X2',
  joinRequests: FieldValue.arrayRemove(x1.uid, x2.uid),
});
await db.doc(`users/${x1.uid}`).update({ groups: FieldValue.arrayUnion(groupId) });
await db.doc(`users/${x2.uid}`).update({ groups: FieldValue.arrayUnion(groupId) });
console.log('  ✓ X1, X2 approved');

// 5. C1, C2 join via open group browse
console.log('\n5. C1, C2 join via open group browse...');
await groupRef.update({
  members: FieldValue.arrayUnion(c1.uid, c2.uid),
  [`memberNames.${c1.uid}`]: 'C1',
  [`memberNames.${c2.uid}`]: 'C2',
});
await db.doc(`users/${c1.uid}`).update({ groups: FieldValue.arrayUnion(groupId) });
await db.doc(`users/${c2.uid}`).update({ groups: FieldValue.arrayUnion(groupId) });
console.log('  ✓ C1, C2 joined');

// 6. Z1 locks the group
console.log('\n6. Z1 locks the group...');
await groupRef.update({ isLocked: true });
console.log('  ✓ Group locked (6/6 members)');

// 7. Pair units
const units = [
  [z1.uid, z2.uid],
  [x1.uid, x2.uid],
  [c1.uid, c2.uid],
];
console.log('\n7. Pairing: Z1+Z2, X1+X2, C1+C2...');
await groupRef.update({ units: units.flat() });
console.log('  ✓ Units paired');

// 8. Run lottery
console.log('\n8. Running lottery...');
const shuffledUnits = shuffle(units);
const hostingOrder = shuffledUnits.map(u => u[0]);

await groupRef.update({ hostingOrder, units: shuffledUnits.flat() });

const batch = db.batch();
for (let i = 0; i < shuffledUnits.length; i++) {
  const eventId = `${groupId}_${i}`;
  batch.set(db.doc(`events/${eventId}`), {
    id: eventId,
    groupId,
    hostUid: shuffledUnits[i][0],
    hostUnit: shuffledUnits[i],
    orderIndex: i,
    status: 'scheduling',
    confirmedDate: null,
    availability: {},
    menu: null,
    menuNote: '',
    menuUploadedAt: null,
    ratings: {},
  });
}
await batch.commit();

const uidToName = uid => Object.values(users).find(u => u.uid === uid)?.username ?? uid;
console.log('  ✓ Hosting order:');
shuffledUnits.forEach((unit, i) => {
  console.log(`    #${i + 1}: ${uidToName(unit[0])} + ${uidToName(unit[1])}`);
});

// 9. Confirm past dates, add menus, set status active
console.log('\n9. Setting confirmed past dates + menus...');

// Dates in the past, spaced 2 weeks apart
const PAST_DATES = ['2026-04-01', '2026-04-15', '2026-04-29'];

// Each unit has a distinct menu flavour
const MENUS = [
  { dishes: [
    { course: 'מנה ראשונה', dish: 'ברוסקטה עגבניות', description: 'על לחם קריספי עם שמן זית' },
    { course: 'מנה עיקרית', dish: 'פסטה קרבונרה', description: 'עם גואנצ\'לה ופרמזן אמיתי' },
    { course: 'קינוח', dish: 'פנה קוטה', description: 'עם ג\'לי מנגו טרופי' },
  ], note: '' },
  { dishes: [
    { course: 'מנה ראשונה', dish: 'סלט קיסר ביתי', description: 'עם רוטב ביתי ועוף על הגריל' },
    { course: 'מנה עיקרית', dish: 'המבורגר אנטרקוט 250 גרם', description: 'עם ריבת בצל וגבינה כחולה' },
    { course: 'קינוח', dish: 'שוקולד לאבה', description: 'חמים עם גלידת וניל' },
  ], note: 'המנה העיקרית מוגשת על לוח עץ' },
  { dishes: [
    { course: 'מנה ראשונה', dish: 'מרק עגבניות שרי', description: 'עם קרם פרש וכוסברה טרייה' },
    { course: 'מנה עיקרית', dish: 'ריזוטו פטריות כמהין', description: 'עם פרמזן ונענע' },
    { course: 'קינוח', dish: 'טירמיסו קלאסי', description: 'עם מסקרפונה ואמרטו' },
  ], note: 'צמחוני לחלוטין' },
];

// Varied ratings — will produce a clear winner/loser
// Format: [food, entertainment]
// Unit 0 host: decent (~7), Unit 1 host: great (~9), Unit 2 host: weak (~5.5)
const RATING_PROFILES = [
  { base: [7, 7],   variance: 1.5 },  // event 0 — composite per rater ~7
  { base: [9, 9],   variance: 1.0 },  // event 1 — composite per rater ~9
  { base: [5, 6],   variance: 1.0 },  // event 2 — composite per rater ~5.5
];

function clamp(n) { return Math.max(1, Math.min(10, Math.round(n))); }
function fakeRating(base, variance) {
  return {
    food:          clamp(base[0] + (Math.random() * variance * 2 - variance)),
    entertainment: clamp(base[1] + (Math.random() * variance * 2 - variance)),
  };
}

const batch2 = db.batch();
const allUids = [z1.uid, z2.uid, x1.uid, x2.uid, c1.uid, c2.uid];

for (let i = 0; i < shuffledUnits.length; i++) {
  const eventId = `${groupId}_${i}`;
  const hostUnit = shuffledUnits[i];
  const nonHosts = allUids.filter(uid => !hostUnit.includes(uid));
  const profile = RATING_PROFILES[i % RATING_PROFILES.length];
  const menuIdx = i % MENUS.length;

  const ratings = {};
  for (const uid of nonHosts) {
    ratings[uid] = fakeRating(profile.base, profile.variance);
  }

  batch2.update(db.doc(`events/${eventId}`), {
    status: 'completed',
    confirmedDate: PAST_DATES[i],
    menu: MENUS[menuIdx].dishes,
    menuNote: MENUS[menuIdx].note,
    menuUploadedAt: Date.now(),
    menuRevealDays: 0,
    ratings,
  });
}
await batch2.commit();
console.log('  ✓ Events updated with dates, menus, and individual ratings');

// 10. Update group to active, mark all as seenLottery, revealIndex stays -1
console.log('\n10. Finalising group state (active, all seen lottery)...');
await groupRef.update({
  status: 'active',
  isLocked: true,
  seenLottery: allUids,
  revealIndex: -1,
  resultsRevealed: false,
});
console.log('  ✓ Group ready for score reveal');

// Print score summary so you know what to expect
console.log('\n  Expected score summary (approximate):');
for (let i = 0; i < shuffledUnits.length; i++) {
  const unit = shuffledUnits[i];
  const p = RATING_PROFILES[i % RATING_PROFILES.length];
  const approxComposite = ((p.base[0] + p.base[1]) / 2).toFixed(1);
  const approxTotal = (parseFloat(approxComposite) * 4).toFixed(1); // 4 raters in a 3-couple game
  const approxAvg = `~${approxComposite}/person × 4 raters = ${approxTotal} total`;
  console.log(`    #${i + 1} ${uidToName(unit[0])}+${uidToName(unit[1])}: ${approxAvg}`);
}

// ── Summary ──────────────────────────────────────────────────────────────────
console.log('\n═══ Complete! ═══');
console.log(`\nGroup: "${GROUP_NAME}"  (ID: ${groupId})`);
console.log(`Invite code: ${inviteCode}`);
console.log(`\nPassword for all: ${PASSWORD}`);
console.log('\nLogin credentials:');
Object.values(users).forEach(u => console.log(`  ${u.username.padEnd(3)}  ${u.email}`));
console.log('\n→ Sign in as Z1 (admin) → Scores tab → see ratings → start reveal');
console.log('→ Sign in as Z2/X1/X2/C1/C2 to see member perspective');
console.log('→ All 3 events have past dates, menus, and per-person ratings');
