import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdir, writeFile } from 'fs/promises';
import { insertMeetSession2 as insertMeetSession, db } from './db.js';
import { geminiJSON } from './gemini.js';
import { STORE_DIR, PIKA_API_KEY, RECALL_API_KEY } from './config.js';
import { logger } from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const BRIEFS_DIR = join(STORE_DIR, 'meet_briefs');

type Platform = 'google_meet' | 'zoom' | 'teams' | 'unknown';

function detectPlatform(url: string): Platform {
  if (url.includes('meet.google.com')) return 'google_meet';
  if (url.includes('zoom.us')) return 'zoom';
  if (url.includes('teams.microsoft.com')) return 'teams';
  return 'unknown';
}

interface BriefContext {
  recentEmails?: string;
  recentMemories?: string;
  upcomingEvents?: string;
}

async function generateBrief(meetUrl: string, context: BriefContext): Promise<string> {
  const prompt = `Generate a pre-meeting briefing for a meeting at: ${meetUrl}

Context:
${context.upcomingEvents ? `Calendar (next 24h):\n${context.upcomingEvents}\n` : ''}
${context.recentEmails ? `Recent emails (30d):\n${context.recentEmails}\n` : ''}
${context.recentMemories ? `Relevant memories:\n${context.recentMemories}\n` : ''}

Format the briefing with:
1. Meeting overview (inferred from URL/context)
2. Key participants (if known)
3. Agenda items to prepare for
4. Relevant context from emails/calendar
5. Suggested talking points
6. Questions to ask

Be concise and actionable. Max 500 words.`;

  const result = await geminiJSON<{ briefing: string }>(prompt, `{ "briefing": string }`);
  return result?.briefing ?? 'Brief generation failed. Meeting at: ' + meetUrl;
}

async function saveBrief(meetId: string, briefText: string): Promise<string> {
  const date = new Date().toISOString().slice(0, 10);
  const dir = join(BRIEFS_DIR, date);
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, `${meetId}_brief.md`);
  await writeFile(filePath, `# Meeting Brief\n\nGenerated: ${new Date().toLocaleString()}\n\n${briefText}`);
  return filePath;
}

async function joinWithPika(meetUrl: string, meetId: string): Promise<boolean> {
  if (!PIKA_API_KEY) {
    logger.warn('PIKA_API_KEY not set — dry-run mode');
    return false;
  }
  // Pika streaming API integration placeholder
  logger.info({ meetUrl }, 'Would join via Pika API (not yet implemented fully)');
  return false;
}

async function joinWithRecall(meetUrl: string, meetId: string): Promise<boolean> {
  if (!RECALL_API_KEY) return false;
  // Recall.ai API integration placeholder
  logger.info({ meetUrl }, 'Would join via Recall.ai (not yet implemented fully)');
  return false;
}

export async function joinMeeting(opts: {
  meetUrl: string;
  autoBrief?: boolean;
  agentId?: string;
}): Promise<{ meetId: string; briefPath?: string; dryRun: boolean }> {
  const meetId = `meet_${Date.now()}`;
  const platform = detectPlatform(opts.meetUrl);

  logger.info({ meetUrl: opts.meetUrl, platform, meetId }, 'joining meeting');

  let briefPath: string | undefined;

  if (opts.autoBrief) {
    // Gather context
    const recentMemories = db.prepare(
      `SELECT summary FROM memories WHERE agent_id=? ORDER BY importance DESC LIMIT 5`
    ).all(opts.agentId ?? 'main').map((r: any) => r.summary).join('\n');

    const briefText = await generateBrief(opts.meetUrl, { recentMemories });
    briefPath = await saveBrief(meetId, briefText);
    logger.info({ briefPath }, 'brief generated');
  }

  // Try to join via provider
  const joined = await joinWithPika(opts.meetUrl, meetId) ||
                 await joinWithRecall(opts.meetUrl, meetId);

  insertMeetSession({
    meet_id: meetId,
    agent_id: opts.agentId ?? 'main',
    platform: String(platform),
    meet_url: opts.meetUrl,
    status: joined ? 'joined' : 'dry_run',
    brief_path: briefPath,
    started_at: Date.now(),
  });

  return { meetId, briefPath, dryRun: !joined };
}

export function listMeetSessions(): any[] {
  return db.prepare('SELECT * FROM meet_sessions ORDER BY started_at DESC LIMIT 20').all() as any[];
}

export function leaveMeeting(meetId: string): void {
  db.prepare(`UPDATE meet_sessions SET status='left', ended_at=? WHERE meet_id=?`).run(Date.now(), meetId);
  logger.info({ meetId }, 'left meeting');
}

// CLI entry point
if (process.argv[1] && process.argv[1].endsWith('meet-cli.js')) {
  const [, , command, ...args] = process.argv;

  (async () => {
    if (command === 'join') {
      const urlArg = args.find(a => a.startsWith('--meet-url='))?.split('=')[1]
                  ?? args[args.indexOf('--meet-url') + 1];
      const autoBrief = args.includes('--auto-brief');
      if (!urlArg) { console.error('Usage: meet join --meet-url <url> [--auto-brief]'); process.exit(1); }
      const result = await joinMeeting({ meetUrl: urlArg, autoBrief });
      console.log(`Meeting ${result.meetId}: ${result.dryRun ? 'dry-run' : 'joined'}`);
      if (result.briefPath) console.log('Brief:', result.briefPath);
    } else if (command === 'list') {
      const sessions = listMeetSessions();
      sessions.forEach(s => console.log(`[${s.meet_id}] ${s.platform} — ${s.status} — ${new Date(s.started_at).toLocaleString()}`));
    } else if (command === 'leave') {
      const id = args[0];
      if (!id) { console.error('Usage: meet leave <meetId>'); process.exit(1); }
      leaveMeeting(id);
      console.log('Left meeting', id);
    } else {
      console.log('Usage: meet <join|list|leave> [options]');
    }
  })().catch(e => { console.error(e); process.exit(1); });
}
