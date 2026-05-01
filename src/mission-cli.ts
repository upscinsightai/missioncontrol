import { insertMission2 as insertMission, db } from './db.js';
import { geminiJSON } from './gemini.js';
import { logger } from './logger.js';

interface MissionClassification {
  priority: number;
  category: string;
  estimated_minutes: number;
}

export async function addMission(opts: {
  agentId: string;
  chatId: string;
  description: string;
  priority?: number;
}): Promise<number> {
  let priority = opts.priority ?? 5;

  if (!opts.priority) {
    const classification = await geminiJSON<MissionClassification>(
      `Classify this task: "${opts.description}"\n\nReturn JSON with: priority (1-10, 10=most urgent), category (string), estimated_minutes (number)`,
      `{ "priority": number, "category": string, "estimated_minutes": number }`
    );
    if (classification?.priority) priority = classification.priority;
  }

  return insertMission({
    agent_id: opts.agentId,
    chat_id: opts.chatId,
    description: opts.description,
    priority,
    status: 'queued',
  });
}

export function listMissions(agentId: string): any[] {
  return db.prepare(
    `SELECT * FROM mission_tasks WHERE agent_id=? AND status NOT IN ('done','cancelled') ORDER BY priority DESC, created_at ASC`
  ).all(agentId) as any[];
}

export function completeMission(id: number): void {
  db.prepare(`UPDATE mission_tasks SET status='done', completed_at=? WHERE id=?`).run(Date.now(), id);
}

export function cancelMission(id: number): void {
  db.prepare(`UPDATE mission_tasks SET status='cancelled' WHERE id=?`).run(id);
}

export function formatMissionList(missions: any[]): string {
  if (missions.length === 0) return 'No active missions.';
  return missions.map((m, i) =>
    `${i + 1}. [P${m.priority}] ${m.description.slice(0, 100)} (${m.status})`
  ).join('\n');
}
