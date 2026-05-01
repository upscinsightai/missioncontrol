import { geminiJSON } from './gemini.js';
import { getUnconsolidatedMemories, markMemoriesConsolidated, insertConsolidation, setSupersededBy } from './db.js';
import { CONSOLIDATION_INTERVAL_MS } from './config.js';
import { logger } from './logger.js';

interface ConsolidationResult {
  insights: string;
  patterns: string[];
  contradictions: Array<{ old_memory_id: number; new_memory_id: number; resolution: string }>;
}

const SCHEMA = `{ "insights": string, "patterns": string[], "contradictions": [{ "old_memory_id": number, "new_memory_id": number, "resolution": string }] }`;

let processing = false;

export async function runConsolidation(agentId: string): Promise<void> {
  if (processing) return;
  processing = true;
  try {
    const mems = getUnconsolidatedMemories(agentId, 20);
    if (mems.length < 3) return;
    const list = mems.map((m: any) => `[${m.id}] (importance ${m.importance}) ${m.summary}`).join('\n');
    const prompt = `Analyze these memories. Find cross-cutting patterns, connections, contradictions (newer supersedes older). Produce a consolidated insight.\n\n${list}`;
    const result = await geminiJSON<ConsolidationResult>(prompt, SCHEMA);
    if (!result) return;
    insertConsolidation({
      agent_id: agentId,
      summary: result.insights ?? 'consolidation',
      insight: result.insights,
      patterns: JSON.stringify(result.patterns ?? []),
      contradictions: JSON.stringify(result.contradictions ?? []),
      source_memory_ids: JSON.stringify(mems.map((m: any) => m.id)),
    });
    for (const c of result.contradictions ?? []) {
      if (c.old_memory_id && c.new_memory_id) setSupersededBy(c.old_memory_id, c.new_memory_id);
    }
    markMemoriesConsolidated(mems.map((m: any) => m.id));
    logger.info({ agentId, count: mems.length }, 'consolidation complete');
  } catch (e) {
    logger.warn({ e: String(e) }, 'consolidation failed');
  } finally {
    processing = false;
  }
}

let loopHandle: NodeJS.Timeout | null = null;

export function startConsolidationLoop(agentId: string): void {
  if (loopHandle) clearInterval(loopHandle);
  loopHandle = setInterval(() => { void runConsolidation(agentId); }, CONSOLIDATION_INTERVAL_MS);
}

export function stopConsolidationLoop(): void {
  if (loopHandle) clearInterval(loopHandle);
  loopHandle = null;
}
