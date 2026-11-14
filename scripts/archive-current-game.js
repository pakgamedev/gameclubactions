/**
 * Sunday job: archive current/game → past/, retag Discord thread.
 * Env: APP_ID, DISCORD_BOT_TOKEN, DISCORD_FORUM_CHANNEL_ID (optional)
 */
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const { Client, GatewayIntentBits } = require('discord.js');

admin.initializeApp();
const db = admin.firestore();

const DONE_TAG = '1455828886805024942';
const { APP_ID, DISCORD_BOT_TOKEN } = process.env;

async function run() {
  const currentDocPath = `artifacts/${APP_ID}/public/data/current/game`;
  const docRef = db.doc(currentDocPath);
  const snapshot = await docRef.get();

  let threadId = null;
  if (snapshot.exists) {
    const game = snapshot.data();
    threadId = game.discord_thread_id || null;

    const pastPath = `artifacts/${APP_ID}/public/data/past/${game.doc_id}`;
    const {
      discord_thread_id,
      discord_thread_url,
      updated_at,
      ...rest
    } = game;

    await db.doc(pastPath).set({
      ...rest,
      archived_at: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log('Archived to:', pastPath);

    await docRef.delete();
    console.log('Deleted current game doc');
  } else {
    console.log('No current game document');
  }

  if (!threadId) {
    const fallbackPath = path.join(
      __dirname,
      '..',
      '.github',
      'workflows',
      'current_thread_id'
    );
    if (fs.existsSync(fallbackPath)) {
      threadId = fs.readFileSync(fallbackPath, 'utf8').trim();
      console.log('Using fallback thread id from file');
    }
  }

  if (!threadId) {
    console.log('No Discord thread id to update');
    return;
  }

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  await client.login(DISCORD_BOT_TOKEN);

  await new Promise((resolve, reject) => {
    client.once('ready', async () => {
      try {
        const thread = await client.channels.fetch(threadId);
        await thread.setAppliedTags([DONE_TAG]);
        console.log('Retagged thread', threadId);
        client.destroy();
        resolve();
      } catch (err) {
        client.destroy();
        reject(err);
      }
    });
  });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
