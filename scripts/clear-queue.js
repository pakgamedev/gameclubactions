/**
 * Delete all queued games (and their votes subcollections).
 *
 * Usage (from gameclubactions root):
 *   GOOGLE_APPLICATION_CREDENTIALS=./service.json APP_ID=... node scripts/clear-queue.js
 *
 * Or with ADC / gcloud auth application-default login.
 * Env: APP_ID (defaults to the web app id used by the club page)
 */
const admin = require('firebase-admin');

const APP_ID =
  process.env.APP_ID || '1:482266938106:web:bad5c2745289a25b246743';

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId: process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'pakgamedev-com',
});

const db = admin.firestore();

async function deleteQueryBatch(query) {
  const snap = await query.get();
  if (snap.empty) return 0;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return snap.size;
}

async function clearVotes(gameRef) {
  // Votes subcollection is usually small; delete in pages of 400
  let total = 0;
  for (;;) {
    const n = await deleteQueryBatch(gameRef.collection('votes').limit(400));
    total += n;
    if (n === 0) break;
  }
  return total;
}

async function run() {
  const col = db.collection(`artifacts/${APP_ID}/public/data/games`);
  const snap = await col.get();
  if (snap.empty) {
    console.log('Queue is already empty.');
    return;
  }

  console.log(`Found ${snap.size} queued game(s). Deleting…`);
  let votesDeleted = 0;
  for (const doc of snap.docs) {
    votesDeleted += await clearVotes(doc.ref);
    await doc.ref.delete();
    console.log(`  deleted ${doc.id}`);
  }
  console.log(`Done. Removed ${snap.size} game(s), ${votesDeleted} vote doc(s).`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
