import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { STORE_DIR } from './config.js';

mkdirSync(STORE_DIR, { recursive: true });
const dbPath = join(STORE_DIR, 'claudeclaw.sqlite');

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      chat_id TEXT NOT NULL,
      agent_id TEXT NOT NULL DEFAULT 'main',
      session_id TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (chat_id, agent_id)
    );

    CREATE TABLE IF NOT EXISTS conversation_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      agent_id TEXT DEFAULT 'main',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_convo_chat ON conversation_log(chat_id, created_at);

    CREATE TABLE IF NOT EXISTS token_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      agent_id TEXT DEFAULT 'main',
      model TEXT,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      estimated_cost REAL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tokens_created ON token_usage(created_at);

    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      agent_id TEXT DEFAULT 'main',
      source TEXT,
      raw_text TEXT,
      summary TEXT,
      entities TEXT,
      topics TEXT,
      connections TEXT,
      importance REAL NOT NULL DEFAULT 0.5,
      salience REAL NOT NULL DEFAULT 1.0,
      consolidated INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      embedding BLOB,
      superseded_by INTEGER,
      created_at INTEGER NOT NULL,
      accessed_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memories_agent ON memories(agent_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_memories_importance ON memories(importance, salience);

    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
      summary, raw_text, content=memories, content_rowid=id
    );

    CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
      INSERT INTO memories_fts(rowid, summary, raw_text) VALUES (new.id, new.summary, new.raw_text);
    END;
    CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
      INSERT INTO memories_fts(memories_fts, rowid, summary, raw_text) VALUES ('delete', old.id, old.summary, old.raw_text);
    END;
    CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE OF summary, raw_text ON memories BEGIN
      INSERT INTO memories_fts(memories_fts, rowid, summary, raw_text) VALUES ('delete', old.id, old.summary, old.raw_text);
      INSERT INTO memories_fts(rowid, summary, raw_text) VALUES (new.id, new.summary, new.raw_text);
    END;

    CREATE TABLE IF NOT EXISTS consolidations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL DEFAULT 'main',
      summary TEXT NOT NULL,
      insight TEXT,
      patterns TEXT,
      contradictions TEXT,
      source_memory_ids TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheduled_tasks (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      prompt TEXT NOT NULL,
      schedule TEXT NOT NULL,
      next_run INTEGER NOT NULL,
      last_run INTEGER,
      last_result TEXT,
      priority INTEGER NOT NULL DEFAULT 3,
      agent_id TEXT NOT NULL DEFAULT 'main',
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sched_due ON scheduled_tasks(status, priority, next_run);

    CREATE TABLE IF NOT EXISTS mission_tasks (
      id TEXT PRIMARY KEY,
      title TEXT,
      chat_id TEXT,
      agent_id TEXT,
      prompt TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL DEFAULT 'queued',
      result TEXT,
      created_at INTEGER NOT NULL,
      completed_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS hive_mind (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL,
      chat_id TEXT,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      metadata TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_hive_agent ON hive_mind(agent_id, created_at);

    CREATE TABLE IF NOT EXISTS inter_agent_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_agent TEXT NOT NULL,
      to_agent TEXT NOT NULL,
      prompt TEXT NOT NULL,
      result TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      completed_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT,
      chat_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      blocked INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

    CREATE TABLE IF NOT EXISTS warroom_transcript (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT,
      speaker TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meet_sessions (
      id TEXT PRIMARY KEY,
      agent_id TEXT,
      meet_url TEXT NOT NULL,
      bot_name TEXT,
      voice_id TEXT,
      image_path TEXT,
      brief_path TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      platform TEXT,
      provider TEXT DEFAULT 'pika',
      created_at INTEGER NOT NULL,
      ended_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS skill_health (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      skill_id TEXT NOT NULL,
      success INTEGER NOT NULL,
      detail TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skill_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      skill_id TEXT NOT NULL,
      chat_id TEXT,
      agent_id TEXT,
      created_at INTEGER NOT NULL
    );
  `);
}

// ===== Sessions =====
export function getSession(chatId: string, agentId: string = 'main'): string | null {
  const row = db.prepare('SELECT session_id FROM sessions WHERE chat_id=? AND agent_id=?').get(chatId, agentId) as any;
  return row?.session_id ?? null;
}

export function setSession(chatId: string, sessionId: string, agentId: string = 'main'): void {
  db.prepare(
    `INSERT INTO sessions (chat_id, agent_id, session_id, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(chat_id, agent_id) DO UPDATE SET session_id=excluded.session_id, updated_at=excluded.updated_at`
  ).run(chatId, agentId, sessionId, Date.now());
}

export function clearSession(chatId: string, agentId: string = 'main'): void {
  db.prepare('DELETE FROM sessions WHERE chat_id=? AND agent_id=?').run(chatId, agentId);
}

// ===== Conversation log =====
export function logMessage(chatId: string, agentId: string, role: string, content: string): void {
  db.prepare('INSERT INTO conversation_log (chat_id, agent_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)').run(
    chatId, agentId, role, content, Date.now()
  );
}

export function recentTurns(chatId: string, limit: number = 20): Array<{ role: string; content: string; created_at: number }> {
  return db.prepare(
    'SELECT role, content, created_at FROM conversation_log WHERE chat_id=? ORDER BY created_at DESC LIMIT ?'
  ).all(chatId, limit) as any[];
}

export function searchConversationHistory(keywords: string[], agentId: string, dayWindow: number = 7, limit: number = 10): any[] {
  if (keywords.length === 0) return [];
  const since = Date.now() - dayWindow * 24 * 60 * 60 * 1000;
  const like = '%' + keywords.join('%') + '%';
  return db.prepare(
    `SELECT * FROM conversation_log WHERE agent_id=? AND created_at>=? AND content LIKE ? ORDER BY created_at DESC LIMIT ?`
  ).all(agentId, since, like, limit) as any[];
}

// ===== Tokens =====
export function logTokenUsage(chatId: string, agentId: string, model: string, input: number, output: number, cost: number): void {
  db.prepare(
    'INSERT INTO token_usage (chat_id, agent_id, model, input_tokens, output_tokens, estimated_cost, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(chatId, agentId, model, input, output, cost, Date.now());
}

export function tokenUsageByDay(days: number = 30): any[] {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  return db.prepare(
    `SELECT date(created_at/1000, 'unixepoch') AS date,
            SUM(input_tokens) AS input_tokens,
            SUM(output_tokens) AS output_tokens,
            SUM(estimated_cost) AS total_cost_estimate
     FROM token_usage WHERE created_at>=? GROUP BY date ORDER BY date DESC`
  ).all(since);
}

// ===== Memory =====
export interface MemoryRow {
  id?: number;
  chat_id: string;
  agent_id: string;
  source?: string;
  raw_text?: string;
  summary: string;
  entities?: string;
  topics?: string;
  connections?: string;
  importance: number;
  salience?: number;
  consolidated?: number;
  pinned?: number;
  embedding?: Buffer;
  superseded_by?: number | null;
  created_at?: number;
  accessed_at?: number;
}

export function insertMemory(m: MemoryRow): number {
  const now = Date.now();
  const r = db.prepare(
    `INSERT INTO memories (chat_id, agent_id, source, raw_text, summary, entities, topics, connections,
       importance, salience, consolidated, pinned, embedding, superseded_by, created_at, accessed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    m.chat_id, m.agent_id, m.source ?? null, m.raw_text ?? null, m.summary,
    m.entities ?? null, m.topics ?? null, m.connections ?? null,
    m.importance, m.salience ?? Math.min(5, m.importance * 5),
    m.consolidated ?? 0, m.pinned ?? 0, m.embedding ?? null, m.superseded_by ?? null,
    m.created_at ?? now, m.accessed_at ?? now
  );
  return Number(r.lastInsertRowid);
}

export function getMemoriesByAgent(agentId: string, limit: number = 50): any[] {
  return db.prepare(
    'SELECT * FROM memories WHERE agent_id=? AND superseded_by IS NULL ORDER BY created_at DESC LIMIT ?'
  ).all(agentId, limit) as any[];
}

export function getUnconsolidatedMemories(agentId: string, limit: number = 20): any[] {
  return db.prepare(
    'SELECT * FROM memories WHERE agent_id=? AND consolidated=0 ORDER BY created_at ASC LIMIT ?'
  ).all(agentId, limit) as any[];
}

export function markMemoriesConsolidated(ids: number[]): void {
  if (ids.length === 0) return;
  const stmt = db.prepare('UPDATE memories SET consolidated=1 WHERE id=?');
  db.exec('BEGIN');
  try {
    for (const id of ids) stmt.run(id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function insertConsolidation(c: { agent_id: string; summary: string; insight?: string; patterns?: string; contradictions?: string; source_memory_ids: string }): number {
  const r = db.prepare(
    `INSERT INTO consolidations (agent_id, summary, insight, patterns, contradictions, source_memory_ids, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(c.agent_id, c.summary, c.insight ?? null, c.patterns ?? null, c.contradictions ?? null, c.source_memory_ids, Date.now());
  return Number(r.lastInsertRowid);
}

export function searchMemoriesFTS(query: string, limit: number = 5): any[] {
  if (!query.trim()) return [];
  const safe = query.replace(/['"]/g, ' ');
  try {
    return db.prepare(
      `SELECT m.* FROM memories m JOIN memories_fts f ON f.rowid=m.id
       WHERE memories_fts MATCH ? AND m.superseded_by IS NULL
       ORDER BY rank LIMIT ?`
    ).all(safe, limit) as any[];
  } catch {
    return [];
  }
}

export function getAllEmbeddings(agentId: string): Array<{ id: number; summary: string; embedding: Buffer }> {
  return db.prepare(
    'SELECT id, summary, embedding FROM memories WHERE agent_id=? AND embedding IS NOT NULL AND superseded_by IS NULL'
  ).all(agentId) as any[];
}

export function updateSalience(id: number, newValue: number): void {
  db.prepare('UPDATE memories SET salience=?, accessed_at=? WHERE id=?').run(
    Math.max(0, Math.min(5, newValue)), Date.now(), id
  );
}

export function pinMemory(id: number): void {
  db.prepare('UPDATE memories SET pinned=1 WHERE id=?').run(id);
}

export function unpinMemory(id: number): void {
  db.prepare('UPDATE memories SET pinned=0 WHERE id=?').run(id);
}

export function setSupersededBy(oldId: number, newId: number): void {
  db.prepare('UPDATE memories SET superseded_by=? WHERE id=?').run(newId, oldId);
}

export function runSalienceDecay(_agentId?: string): void {
  const now = Date.now();
  db.prepare(`UPDATE memories SET salience = salience * 0.99 WHERE pinned=0 AND importance>=0.8`).run();
  db.prepare(`UPDATE memories SET salience = salience * 0.98 WHERE pinned=0 AND importance>=0.5 AND importance<0.8`).run();
  db.prepare(`UPDATE memories SET salience = salience * 0.95 WHERE pinned=0 AND importance<0.5`).run();
  db.prepare(`DELETE FROM memories WHERE pinned=0 AND salience<0.05`).run();
  void now;
}

export function getRecentHighImportanceMemories(agentId: string, limit: number = 5): any[] {
  return db.prepare(
    'SELECT * FROM memories WHERE agent_id=? AND importance>=0.7 AND superseded_by IS NULL ORDER BY created_at DESC LIMIT ?'
  ).all(agentId, limit) as any[];
}

export function getRecentConsolidations(agentId: string, limit: number = 3): any[] {
  return db.prepare('SELECT * FROM consolidations WHERE agent_id=? ORDER BY created_at DESC LIMIT ?').all(agentId, limit) as any[];
}

// ===== Scheduled tasks =====
export function insertScheduledTask(t: { id?: string; chat_id: string; prompt: string; schedule: string; next_run: number; agent_id?: string; priority?: number }): string {
  const id = t.id ?? randomUUID();
  db.prepare(
    `INSERT INTO scheduled_tasks (id, chat_id, prompt, schedule, next_run, agent_id, priority, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(id, t.chat_id, t.prompt, t.schedule, t.next_run, t.agent_id ?? 'main', t.priority ?? 3, Date.now());
  return id;
}

export function getDueTasks(now: number = Date.now()): any[] {
  return db.prepare(
    `SELECT * FROM scheduled_tasks WHERE status='active' AND next_run<=? ORDER BY priority ASC, next_run ASC`
  ).all(now) as any[];
}

export function markTaskRunning(id: string): void {
  db.prepare(`UPDATE scheduled_tasks SET status='running' WHERE id=?`).run(id);
}

export function updateTaskAfterRun(id: string, result: string, nextRun: number, status: string = 'active'): void {
  db.prepare(`UPDATE scheduled_tasks SET last_run=?, last_result=?, next_run=?, status=? WHERE id=?`)
    .run(Date.now(), result, nextRun, status, id);
}

export function pauseTask(id: string): void {
  db.prepare(`UPDATE scheduled_tasks SET status='paused' WHERE id=?`).run(id);
}

export function resumeTask(id: string, nextRun: number): void {
  db.prepare(`UPDATE scheduled_tasks SET status='active', next_run=? WHERE id=?`).run(nextRun, id);
}

export function deleteTask(id: string): void {
  db.prepare('DELETE FROM scheduled_tasks WHERE id=?').run(id);
}

export function listScheduledTasks(agentId?: string): any[] {
  if (agentId) return db.prepare('SELECT * FROM scheduled_tasks WHERE agent_id=? ORDER BY created_at DESC').all(agentId) as any[];
  return db.prepare('SELECT * FROM scheduled_tasks ORDER BY created_at DESC').all() as any[];
}

export function resetStuckTasks(): void {
  db.prepare(`UPDATE scheduled_tasks SET status='active' WHERE status='running'`).run();
}

// ===== Missions =====
export function insertMission(m: { id?: string; title?: string; chat_id?: string; agent_id?: string; prompt: string; priority?: number }): string {
  const id = m.id ?? randomUUID();
  db.prepare(
    `INSERT INTO mission_tasks (id, title, chat_id, agent_id, prompt, priority, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'queued', ?)`
  ).run(id, m.title ?? null, m.chat_id ?? null, m.agent_id ?? null, m.prompt, m.priority ?? 3, Date.now());
  return id;
}

export function getNextQueuedMission(): any | null {
  return db.prepare(
    `SELECT * FROM mission_tasks WHERE status='queued' ORDER BY priority ASC, created_at ASC LIMIT 1`
  ).get() ?? null;
}

export function completeMission(id: string, result: string): void {
  db.prepare(`UPDATE mission_tasks SET status='completed', result=?, completed_at=? WHERE id=?`).run(result, Date.now(), id);
}

export function cancelMission(id: string): void {
  db.prepare(`UPDATE mission_tasks SET status='cancelled' WHERE id=?`).run(id);
}

export function getMissionResult(id: string): any | null {
  return db.prepare('SELECT * FROM mission_tasks WHERE id=?').get(id) ?? null;
}

export function listMissions(): any[] {
  return db.prepare(`SELECT * FROM mission_tasks ORDER BY priority ASC, created_at DESC`).all() as any[];
}

export function assignMission(id: string, agentId: string): void {
  db.prepare(`UPDATE mission_tasks SET agent_id=? WHERE id=?`).run(agentId, id);
}

// ===== Hive mind =====
export function logToHiveMind(agentId: string, actionType: string, summary: string, metadata?: any, chatId?: string): void {
  db.prepare(
    'INSERT INTO hive_mind (agent_id, chat_id, action_type, summary, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(agentId, chatId ?? null, actionType, summary, metadata ? JSON.stringify(metadata) : null, Date.now());
}

export function getRecentHiveMind(limit: number = 20): any[] {
  return db.prepare('SELECT * FROM hive_mind ORDER BY created_at DESC LIMIT ?').all(limit) as any[];
}

// ===== Inter-agent =====
export function insertInterAgentTask(t: { from_agent: string; to_agent: string; prompt: string }): number {
  const r = db.prepare(
    `INSERT INTO inter_agent_tasks (from_agent, to_agent, prompt, status, created_at) VALUES (?, ?, ?, 'pending', ?)`
  ).run(t.from_agent, t.to_agent, t.prompt, Date.now());
  return Number(r.lastInsertRowid);
}

export function completeInterAgentTask(id: number, result: string): void {
  db.prepare(`UPDATE inter_agent_tasks SET status='completed', result=?, completed_at=? WHERE id=?`).run(result, Date.now(), id);
}

// ===== Audit =====
export function insertAuditEntry(e: { agent_id?: string; chat_id?: string; action: string; detail?: string; blocked?: boolean }): void {
  db.prepare(
    `INSERT INTO audit_log (agent_id, chat_id, action, detail, blocked, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(e.agent_id ?? null, e.chat_id ?? null, e.action, e.detail ?? null, e.blocked ? 1 : 0, Date.now());
}

export function getAuditEntries(agentId?: string, limit: number = 100): any[] {
  if (agentId) return db.prepare('SELECT * FROM audit_log WHERE agent_id=? ORDER BY created_at DESC LIMIT ?').all(agentId, limit) as any[];
  return db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?').all(limit) as any[];
}

// ===== War Room transcript =====
export function insertWarroomTurn(agentId: string | null, speaker: string, content: string): void {
  db.prepare(`INSERT INTO warroom_transcript (agent_id, speaker, content, created_at) VALUES (?, ?, ?, ?)`)
    .run(agentId, speaker, content, Date.now());
}

// ===== Meet sessions =====
export function insertMeetSession(s: { id?: string; agent_id?: string; meet_url: string; bot_name?: string; voice_id?: string; image_path?: string; brief_path?: string; platform?: string; provider?: string }): string {
  const id = s.id ?? randomUUID();
  db.prepare(
    `INSERT INTO meet_sessions (id, agent_id, meet_url, bot_name, voice_id, image_path, brief_path, platform, provider, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(id, s.agent_id ?? null, s.meet_url, s.bot_name ?? null, s.voice_id ?? null, s.image_path ?? null,
        s.brief_path ?? null, s.platform ?? null, s.provider ?? 'pika', Date.now());
  return id;
}

export function updateMeetSessionStatus(id: string, status: string): void {
  const ended = status === 'ended' || status === 'completed' ? Date.now() : null;
  db.prepare(`UPDATE meet_sessions SET status=?, ended_at=? WHERE id=?`).run(status, ended, id);
}

export function listMeetSessions(limit: number = 50): any[] {
  return db.prepare('SELECT * FROM meet_sessions ORDER BY created_at DESC LIMIT ?').all(limit) as any[];
}

// ─── Compatibility aliases ────────────────────────────────────────────────────

export const initDb = initDatabase;

export function insertConversationLog(m: { chat_id: string; agent_id: string; role: string; content: string }): void {
  logMessage(m.chat_id, m.agent_id, m.role, m.content);
}

export function logTokenUsage2(m: { chat_id: string; agent_id: string; model: string; input_tokens: number; output_tokens: number }): void {
  logTokenUsage(m.chat_id, m.agent_id, m.model, m.input_tokens, m.output_tokens, 0);
}

export function getSessionObj(chatId: string, agentId: string = 'main'): { session_id: string } | null {
  const row = db.prepare('SELECT session_id FROM sessions WHERE chat_id=? AND agent_id=?').get(chatId, agentId) as any;
  return row ?? null;
}

export function getDueTasks2(agentId: string): any[] {
  return db.prepare(
    `SELECT * FROM scheduled_tasks WHERE agent_id=? AND status='active' AND next_run<=? ORDER BY priority ASC, next_run ASC`
  ).all(agentId, Date.now()) as any[];
}

export function updateTaskStatus(id: number | string, status: string): void {
  db.prepare(`UPDATE scheduled_tasks SET status=? WHERE id=?`).run(status, id);
}

export function insertScheduledTask2(t: {
  agent_id: string; name: string; prompt: string;
  next_run_at: number; cron_expression?: string; priority?: number; status?: string;
}): number {
  const r = db.prepare(
    `INSERT INTO scheduled_tasks (id, chat_id, prompt, schedule, next_run, agent_id, priority, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    randomUUID(), '', t.prompt, t.cron_expression ?? 'once',
    t.next_run_at, t.agent_id, t.priority ?? 5, t.status ?? 'active', Date.now()
  );
  return Number(r.lastInsertRowid);
}

export function insertMission2(m: {
  agent_id: string; chat_id: string; description: string; priority: number; status: string;
}): number {
  const r = db.prepare(
    `INSERT INTO mission_tasks (id, title, chat_id, agent_id, prompt, priority, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), m.description.slice(0, 100), m.chat_id, m.agent_id, m.description, m.priority, m.status, Date.now());
  return Number(r.lastInsertRowid);
}

export function insertInterAgentTask2(t: { from_agent_id: string; to_agent_id: string; task: string; status: string }): number {
  const r = db.prepare(
    `INSERT INTO inter_agent_tasks (from_agent, to_agent, prompt, status, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(t.from_agent_id, t.to_agent_id, t.task, t.status, Date.now());
  return Number(r.lastInsertRowid);
}

export function logToHiveMind2(m: { agent_id: string; chat_id: string; event_type: string; payload: string }): void {
  db.prepare(
    'INSERT INTO hive_mind (agent_id, chat_id, action_type, summary, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(m.agent_id, m.chat_id, m.event_type, m.payload.slice(0, 200), m.payload, Date.now());
}

export function insertMeetSession2(s: {
  meet_id: string; agent_id: string; platform: string; meet_url: string;
  status: string; brief_path?: string; started_at: number;
}): void {
  db.prepare(
    `INSERT OR REPLACE INTO meet_sessions (id, agent_id, meet_url, platform, status, brief_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(s.meet_id, s.agent_id, s.meet_url, s.platform, s.status, s.brief_path ?? null, s.started_at);
}
