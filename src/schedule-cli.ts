import { scheduleTask } from './scheduler.js';
import { db } from './db.js';
import parseCron from 'cron-parser';

export function parseScheduleCommand(text: string, agentId: string): string {
  // Commands:
  //   /schedule list
  //   /schedule delete <id>
  //   /schedule pause <id>
  //   /schedule resume <id>
  //   /schedule add <name> | <prompt> | at <time> | cron <expr>
  const parts = text.replace(/^\/schedule\s*/i, '').trim();

  if (parts === 'list') {
    const rows = db.prepare(
      `SELECT id, name, status, next_run_at, cron_expression FROM scheduled_tasks WHERE agent_id=? ORDER BY next_run_at ASC`
    ).all(agentId) as any[];
    if (rows.length === 0) return 'No scheduled tasks.';
    return rows.map(r => {
      const when = r.cron_expression ?? new Date(r.next_run_at).toLocaleString();
      return `[${r.id}] ${r.name} — ${r.status} — ${when}`;
    }).join('\n');
  }

  const deleteMatch = parts.match(/^delete\s+(\d+)/i);
  if (deleteMatch) {
    db.prepare(`DELETE FROM scheduled_tasks WHERE id=? AND agent_id=?`).run(Number(deleteMatch[1]), agentId);
    return `Task ${deleteMatch[1]} deleted.`;
  }

  const pauseMatch = parts.match(/^pause\s+(\d+)/i);
  if (pauseMatch) {
    db.prepare(`UPDATE scheduled_tasks SET status='paused' WHERE id=? AND agent_id=?`).run(Number(pauseMatch[1]), agentId);
    return `Task ${pauseMatch[1]} paused.`;
  }

  const resumeMatch = parts.match(/^resume\s+(\d+)/i);
  if (resumeMatch) {
    db.prepare(`UPDATE scheduled_tasks SET status='pending' WHERE id=? AND agent_id=?`).run(Number(resumeMatch[1]), agentId);
    return `Task ${resumeMatch[1]} resumed.`;
  }

  const addMatch = parts.match(/^add\s+(.+?)\s*\|\s*(.+?)(?:\s*\|\s*(?:at\s+(.+?)|cron\s+(.+?)))?$/i);
  if (addMatch) {
    const [, name, prompt, atStr, cronExpr] = addMatch;
    let runAt: number | undefined;
    let cron: string | undefined;

    if (cronExpr) {
      try {
        const interval = parseCron.parseExpression(cronExpr.trim());
        runAt = interval.next().getTime();
        cron = cronExpr.trim();
      } catch {
        return `Invalid cron expression: ${cronExpr}`;
      }
    } else if (atStr) {
      const d = new Date(atStr.trim());
      if (isNaN(d.getTime())) return `Invalid date: ${atStr}`;
      runAt = d.getTime();
    }

    const id = scheduleTask({ agentId, name: name.trim(), prompt: prompt.trim(), runAt, cronExpression: cron });
    return `Task #${id} scheduled: "${name.trim()}"`;
  }

  return 'Usage: /schedule list | add <name> | <prompt> | cron <expr> | delete <id> | pause <id> | resume <id>';
}
