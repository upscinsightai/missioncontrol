import { generateEmbedding, decodeEmbedding, cosineSimilarity } from './embeddings.js';
import { getAllEmbeddings, searchMemoriesFTS, getRecentHighImportanceMemories, getRecentConsolidations, searchConversationHistory, db } from './db.js';
import { MEMORY_SEMANTIC_THRESHOLD, MEMORY_NUDGE_INTERVAL_TURNS, MEMORY_NUDGE_INTERVAL_HOURS } from './config.js';

export interface MemoryContext {
  text: string;
  surfacedIds: number[];
}

function extractKeywords(text: string): string[] {
  return text.toLowerCase().split(/\W+/).filter((w) => w.length > 4).slice(0, 10);
}

export async function buildMemoryContext(query: string, agentId: string): Promise<MemoryContext> {
  const surfaced = new Map<number, any>();

  // Layer 1: semantic
  const qEmbed = await generateEmbedding(query);
  if (qEmbed) {
    const all = getAllEmbeddings(agentId);
    const scored = all.map((r) => ({ id: r.id, summary: r.summary, score: cosineSimilarity(qEmbed, decodeEmbedding(r.embedding)) }))
      .filter((s) => s.score >= MEMORY_SEMANTIC_THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    for (const s of scored) {
      const row = db.prepare('SELECT * FROM memories WHERE id=?').get(s.id) as any;
      if (row) surfaced.set(s.id, row);
    }
  }

  // Layer 2: FTS5
  const fts = searchMemoriesFTS(extractKeywords(query).join(' OR '), 5);
  for (const m of fts) surfaced.set(m.id, m);

  // Layer 3: recent high-importance
  const recent = getRecentHighImportanceMemories(agentId, 5);
  for (const m of recent) surfaced.set(m.id, m);

  // Layer 4: consolidation insights
  const cons = getRecentConsolidations(agentId, 3);

  // Layer 5: conversation history
  const history = searchConversationHistory(extractKeywords(query), agentId, 7, 10);

  const memList = Array.from(surfaced.values());
  const lines: string[] = [];
  if (memList.length > 0) {
    lines.push('## Relevant memories');
    for (const m of memList) lines.push(`- (${m.importance.toFixed(2)}) ${m.summary}`);
  }
  if (cons.length > 0) {
    lines.push('\n## Consolidation insights');
    for (const c of cons) lines.push(`- ${c.summary}`);
  }
  if (history.length > 0) {
    lines.push('\n## Past conversation context');
    for (const h of history.slice(0, 5)) lines.push(`- ${h.role}: ${String(h.content).slice(0, 200)}`);
  }

  return { text: lines.join('\n'), surfacedIds: Array.from(surfaced.keys()) };
}

const turnsSinceNudge = new Map<string, number>();
const lastNudgeAt = new Map<string, number>();

export function shouldNudgeMemory(chatId: string): boolean {
  const turns = turnsSinceNudge.get(chatId) ?? 0;
  const last = lastNudgeAt.get(chatId) ?? 0;
  const hoursSince = (Date.now() - last) / (60 * 60 * 1000);
  if (turns >= MEMORY_NUDGE_INTERVAL_TURNS || hoursSince >= MEMORY_NUDGE_INTERVAL_HOURS) {
    turnsSinceNudge.set(chatId, 0);
    lastNudgeAt.set(chatId, Date.now());
    return true;
  }
  turnsSinceNudge.set(chatId, turns + 1);
  return false;
}
