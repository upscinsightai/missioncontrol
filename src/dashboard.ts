import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { db } from './db.js';
import { chatEvents } from './state.js';
import { activeSessions } from './state.js';
import { DASHBOARD_TOKEN, DASHBOARD_PORT } from './config.js';
import { getDashboardHtml } from './dashboard-html.js';
import { logger } from './logger.js';

const app = new Hono();

function authMiddleware(c: any, next: any) {
  const token = c.req.query('token') ?? c.req.header('X-Dashboard-Token');
  if (token !== DASHBOARD_TOKEN) {
    return c.text('Unauthorized', 401);
  }
  return next();
}

// ─── Liveness (no auth) ────────────────────────────────────────────────────────
app.get('/healthz', (c) => c.json({ ok: true, ts: Date.now() }));

// ─── Static SPA ────────────────────────────────────────────────────────────────
app.get('/', (c) => {
  const token = c.req.query('token');
  if (token !== DASHBOARD_TOKEN) return c.text('Unauthorized', 401);
  return c.html(getDashboardHtml());
});

// ─── REST API ──────────────────────────────────────────────────────────────────
app.use('/api/*', authMiddleware);

app.get('/api/stats', (c) => {
  const totalMsgs = (db.prepare('SELECT COUNT(*) as n FROM conversation_log').get() as any)?.n ?? 0;
  const totalMemories = (db.prepare('SELECT COUNT(*) as n FROM memories').get() as any)?.n ?? 0;
  const totalTokens = (db.prepare('SELECT SUM(input_tokens+output_tokens) as n FROM token_usage').get() as any)?.n ?? 0;
  const activeSess = activeSessions.size;
  return c.json({ totalMsgs, totalMemories, totalTokens, activeSessions: activeSess });
});

app.get('/api/conversations/:chatId', (c) => {
  const { chatId } = c.req.param();
  const limit = Number(c.req.query('limit') ?? 50);
  const rows = db.prepare(
    'SELECT * FROM conversation_log WHERE chat_id=? ORDER BY created_at DESC LIMIT ?'
  ).all(chatId, limit);
  return c.json(rows);
});

app.get('/api/memories', (c) => {
  const agentId = c.req.query('agent_id') ?? 'main';
  const rows = db.prepare(
    'SELECT id, summary, importance, salience, pinned, created_at FROM memories WHERE agent_id=? ORDER BY importance DESC LIMIT 100'
  ).all(agentId);
  return c.json(rows);
});

app.post('/api/memories/:id/pin', async (c) => {
  const id = Number(c.req.param('id'));
  db.prepare('UPDATE memories SET pinned=1 WHERE id=?').run(id);
  return c.json({ ok: true });
});

app.post('/api/memories/:id/delete', async (c) => {
  const id = Number(c.req.param('id'));
  db.prepare('DELETE FROM memories WHERE id=?').run(id);
  return c.json({ ok: true });
});

app.get('/api/tokens', (c) => {
  const agentId = c.req.query('agent_id') ?? 'main';
  const rows = db.prepare(
    `SELECT date(created_at/1000, 'unixepoch') as day, SUM(input_tokens) as input, SUM(output_tokens) as output
     FROM token_usage WHERE agent_id=?
     GROUP BY day ORDER BY day DESC LIMIT 30`
  ).all(agentId);
  return c.json(rows);
});

app.get('/api/audit', (c) => {
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 100').all();
  return c.json(rows);
});

app.get('/api/agents', (c) => {
  const rows = db.prepare('SELECT DISTINCT agent_id FROM sessions').all();
  return c.json(rows);
});

app.get('/api/tasks', (c) => {
  const agentId = c.req.query('agent_id') ?? 'main';
  const rows = db.prepare('SELECT * FROM scheduled_tasks WHERE agent_id=? ORDER BY next_run_at ASC').all(agentId);
  return c.json(rows);
});

app.get('/api/missions', (c) => {
  const agentId = c.req.query('agent_id') ?? 'main';
  const rows = db.prepare("SELECT * FROM mission_tasks WHERE agent_id=? AND status NOT IN ('done','cancelled') ORDER BY priority DESC").all(agentId);
  return c.json(rows);
});

app.get('/api/hive', (c) => {
  const rows = db.prepare('SELECT * FROM hive_mind ORDER BY created_at DESC LIMIT 100').all();
  return c.json(rows);
});

// ─── SSE ───────────────────────────────────────────────────────────────────────
app.get('/api/events', (c) => {
  const token = c.req.query('token');
  if (token !== DASHBOARD_TOKEN) return c.text('Unauthorized', 401);

  return new Response(
    new ReadableStream({
      start(controller) {
        const send = (data: any) => {
          try {
            controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`));
          } catch {}
        };

        send({ type: 'connected' });
        chatEvents.on('event', send);

        // Cleanup on close
        c.req.raw.signal?.addEventListener('abort', () => {
          chatEvents.off('event', send);
          try { controller.close(); } catch {}
        });
      },
    }),
    {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    }
  );
});

// ─── War Room proxy route ─────────────────────────────────────────────────────
app.get('/warroom', (c) => {
  const token = c.req.query('token');
  if (token !== DASHBOARD_TOKEN) return c.text('Unauthorized', 401);
  try {
    const { getWarRoomHtml } = require('./warroom-html.js');
    return c.html(getWarRoomHtml());
  } catch {
    return c.text('War Room not enabled or not built.', 503);
  }
});

export async function startDashboardServer(): Promise<void> {
  const port = DASHBOARD_PORT ?? 3141;
  serve({ fetch: app.fetch, port, hostname: '0.0.0.0' });
  logger.info({ port, host: '0.0.0.0' }, 'Dashboard started');
}
