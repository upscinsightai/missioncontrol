import { db } from './db.js';

export function getDailyTokens(agentId?: string): { input: number; output: number; cost: number } {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const sql = agentId
    ? 'SELECT SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(estimated_cost) AS c FROM token_usage WHERE created_at>=? AND agent_id=?'
    : 'SELECT SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(estimated_cost) AS c FROM token_usage WHERE created_at>=?';
  const row = (agentId ? db.prepare(sql).get(since, agentId) : db.prepare(sql).get(since)) as any;
  return { input: row?.i ?? 0, output: row?.o ?? 0, cost: row?.c ?? 0 };
}

export function checkBudget(dailyLimit: number, agentId?: string): { ok: boolean; spent: number; remaining: number } {
  const spent = getDailyTokens(agentId).cost;
  return { ok: spent < dailyLimit, spent, remaining: Math.max(0, dailyLimit - spent) };
}
