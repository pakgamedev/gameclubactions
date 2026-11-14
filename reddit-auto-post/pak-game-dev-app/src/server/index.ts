import express from 'express';
import { createServer, getServerPort, context, reddit, scheduler } from '@devvit/web/server';
import type { Response } from 'express';
import type { UIResponse } from '@devvit/web/shared';

const app = express();
app.use(express.json());

const router = express.Router();

type WeeklyPostJson = {
  title: string;
  body: string;
  header_image?: string;
  club_url?: string;
  discord_thread_url?: string;
  game_url?: string;
  game_name?: string;
};

const POST_JSON_URL =
  'https://pakgamedev.com/gameclubactions/reddit-auto-post/post.json';

async function fetchWeeklyPayload(): Promise<WeeklyPostJson> {
  const response = await fetch(POST_JSON_URL);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  const data = (await response.json()) as WeeklyPostJson;
  if (!data.title || !data.body) {
    throw new Error('JSON must contain "title" and "body" fields');
  }
  return data;
}

function enrichBody(data: WeeklyPostJson): string {
  const lines = [data.body.trim()];
  if (data.club_url && !data.body.includes(data.club_url)) {
    lines.push('', `Club board: ${data.club_url}`);
  }
  if (data.discord_thread_url) {
    lines.push(`This week's Discord thread: ${data.discord_thread_url}`);
  }
  lines.push(
    '',
    'Discussion happens on Discord — Reddit comments are welcome as a gateway, then join the week's thread.'
  );
  return lines.join('\n');
}

async function submitWeeklyPost() {
  const { subredditName } = context;
  if (!subredditName) {
    throw new Error('subredditName is required');
  }

  const data = await fetchWeeklyPayload();
  const text = enrichBody(data);

  await reddit.submitCustomPost({
    subredditName,
    title: data.title,
    entry: 'default',
    userGeneratedContent: {
      text,
    },
  });
}

// Scheduler: Monday after Discord pick (post.json must already be updated)
router.post('/internal/scheduler/weekly-game', async (_req, res) => {
  try {
    await submitWeeklyPost();
    res.status(200).json({ status: 'ok', message: 'Weekly club post submitted' });
  } catch (error) {
    console.error('Scheduler weekly-game error:', error);
    res.status(500).json({
      status: 'error',
      message: error instanceof Error ? error.message : 'Failed to create post',
    });
  }
});

router.post(
  '/internal/menu/weekly-game',
  async (_req, res: Response<UIResponse>) => {
    try {
      const runAt = new Date();
      await scheduler.runJob({
        id: `manual-github-post-${Date.now()}`,
        name: 'weekly-game',
        data: {},
        runAt,
      });
      res.json({
        showToast: {
          text: 'Scheduled weekly club post to run now',
          appearance: 'success',
        },
      });
    } catch (error) {
      console.error('Error scheduling manual weekly-game task:', error);
      res.json({
        showToast: {
          text: 'Failed to schedule task',
          appearance: 'neutral',
        },
      });
    }
  }
);

export async function createPost() {
  const { subredditName } = context;
  if (!subredditName) throw new Error('subredditName is required');

  await reddit.submitCustomPost({
    subredditName,
    title: 'Welcome To Pak Game Dev!',
    entry: 'default',
    postData: {},
  });
}

router.post(
  '/internal/menu/create-post',
  async (_req, res: Response<UIResponse>) => {
    try {
      await createPost();
      res.json({
        showToast: { text: 'Post created', appearance: 'success' },
      });
    } catch (error) {
      console.error('create-post error:', error);
      res.json({
        showToast: { text: 'Failed to create post', appearance: 'neutral' },
      });
    }
  }
);

app.use(router);

const server = createServer(app);
server.on('error', (err) => console.error(`server error; ${err.stack}`));
server.listen(getServerPort());
