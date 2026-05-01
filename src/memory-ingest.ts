import { geminiJSON } from './gemini.js';
import { generateEmbedding, encodeEmbedding, decodeEmbedding, cosineSimilarity } from './embeddings.js';
import { insertMemory, getAllEmbeddings, updateSalience } from './db.js';
import { MEMORY_DEDUP_THRESHOLD, MEMORY_IMPORTANCE_THRESHOLD, ADMIN_CHAT_ID } from './config.js';
import { logger } from './logger.js';

interface Extracted {
  memories: Array<{
    summary: string;
    entities?: string[];
    topics?: string[];
    importance: number;
  }>;
}

const EXTRACTION_SCHEMA = `{ "memories": [{ "summary": string, "entities": string[], "topics": string[], "importance": number }] }`;

export async function ingestConversation(chatId: string, agentId: string, messages: Array<{ role: string; content: string }>): Promise<void> {
  if (messages.length === 0) return;
  const usable = messages.filter((m) => m.content.length >= 15 && !m.content.startsWith('/'));
  if (usable.length === 0) return;

  const transcript = usable.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
  const prompt = `Read this conversation. Extract any facts, preferences, decisions, or context worth remembering long-term. Score each by importance (0-1).\n\n${transcript}`;
  const result = await geminiJSON<Extracted>(prompt, EXTRACTION_SCHEMA);
  if (!result?.memories) return;

  const surviving = result.memories.filter((m) => m.importance >= MEMORY_IMPORTANCE_THRESHOLD);
  const existing = getAllEmbeddings(agentId).map((r) => ({ id: r.id, summary: r.summary, vec: decodeEmbedding(r.embedding) }));

  for (const mem of surviving) {
    const embed = await generateEmbedding(mem.summary);
    if (!embed) continue;
    let isDup = false;
    for (const ex of existing) {
      if (cosineSimilarity(embed, ex.vec) > MEMORY_DEDUP_THRESHOLD) { isDup = true; break; }
    }
    if (isDup) continue;
    const id = insertMemory({
      chat_id: chatId,
      agent_id: agentId,
      source: 'conversation',
      raw_text: transcript.slice(0, 4000),
      summary: mem.summary,
      entities: JSON.stringify(mem.entities ?? []),
      topics: JSON.stringify(mem.topics ?? []),
      importance: mem.importance,
      salience: Math.min(5, mem.importance * 5),
      embedding: encodeEmbedding(embed),
    });
    logger.info({ id, importance: mem.importance }, 'memory inserted');
    if (mem.importance >= 0.8) {
      void notifyHighImportance({ id, summary: mem.summary, importance: mem.importance });
    }
  }
}

async function notifyHighImportance(mem: { id: number; summary: string; importance: number }): Promise<void> {
  if (!ADMIN_CHAT_ID) return;
  logger.info({ mem }, 'high-importance memory (admin notify hook stub)');
}

interface RelevanceResult {
  used: number[];
  unused: number[];
}

export async function evaluateRelevance(surfacedIds: number[], userQuestion: string, assistantResponse: string): Promise<void> {
  if (surfacedIds.length === 0) return;
  const prompt = `User asked: ${userQuestion}\n\nAssistant answered: ${assistantResponse}\n\nMemory IDs surfaced: ${surfacedIds.join(',')}\n\nWhich IDs were actually useful? Return JSON.`;
  const res = await geminiJSON<RelevanceResult>(prompt, `{ "used": number[], "unused": number[] }`);
  if (!res) return;
  for (const id of res.used ?? []) {
    const row: any = (await import('./db.js')).db.prepare('SELECT salience FROM memories WHERE id=?').get(id);
    if (row) updateSalience(id, Math.min(5.0, (row.salience ?? 1) + 0.1));
  }
  for (const id of res.unused ?? []) {
    const row: any = (await import('./db.js')).db.prepare('SELECT salience FROM memories WHERE id=?').get(id);
    if (row) updateSalience(id, Math.max(0.05, (row.salience ?? 1) - 0.05));
  }
}
