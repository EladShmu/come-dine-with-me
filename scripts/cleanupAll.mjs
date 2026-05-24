/**
 * Deletes ALL users, groups, events, and posts from the project.
 * Run: node scripts/cleanupAll.mjs
 */

import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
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

async function deleteCollection(name) {
  const snap = await db.collection(name).get();
  if (snap.empty) { console.log(`  ${name}: empty`); return; }
  const batch = db.batch();
  snap.docs.forEach(d => batch.delete(d.ref));
  await batch.commit();
  console.log(`  ✓ Deleted ${snap.size} docs from ${name}`);
}

async function deleteAllUsers() {
  let deleted = 0;
  let pageToken;
  do {
    const result = await auth.listUsers(1000, pageToken);
    if (result.users.length) {
      await auth.deleteUsers(result.users.map(u => u.uid));
      deleted += result.users.length;
    }
    pageToken = result.pageToken;
  } while (pageToken);
  console.log(`  ✓ Deleted ${deleted} auth users`);
}

console.log('═══ Cleanup ALL data ═══\n');
console.log('Deleting Firestore collections...');
await deleteCollection('users');
await deleteCollection('groups');
await deleteCollection('events');
await deleteCollection('posts');
console.log('\nDeleting Auth users...');
await deleteAllUsers();
console.log('\n═══ Done — project is clean ═══');
