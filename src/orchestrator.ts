import { readFileSync } from 'fs';
import { runAgentWithRetry } from './agent.js';
import { getAgentConfig, loadAgentConfigs } from './agent-config.js';
import { logToHiveMind2 as logToHiveMind, insertInterAgentTask2 as insertInterAgentTask, db } from './db.js';
import { logger } from './logger.js';

export const AGENT_COLORS: Record<string, string> = {
  main: '#4A9EFF',
  comms: '#FF6B9D',
  content: '#A8FF78',
  ops: '#FFD93D',
  research: '#C77DFF',
};

const DEFAULT_COLORS = [
  '#FF6B6B','#4ECDC4','#45B7D1','#96CEB4','#FFEAA7',
  '#DDA0DD','#98D8C8','#F7DC6F','#BB8FCE','#82E0AA',
  '#F0B27A','#85C1E9','#F1948A','#82E0AA','#AED6F1',
];

let colorIndex = 5;
export function assignColor(agentId: string): string {
  if (AGENT_COLORS[agentId]) return AGENT_COLORS[agentId];
  const color = DEFAULT_COLORS[colorIndex % DEFAULT_COLORS.length];
  AGENT_COLORS[agentId] = color;
  colorIndex++;
  return color;
}

export const AGENT_ID_REGEX = /^[a-z][a-z0-9_-]{0,29}$/;
export const MAX_AGENTS = 20;

export function parseAgentMention(text: string): { agentId: string; message: string } | null {
  const match = text.match(/^@([a-z][a-z0-9_-]{0,29}):\s*([\s\S]+)/i);
  if (!match) return null;
  return { agentId: match[1].toLowerCase(), message: match[2].trim() };
}

export async function delegateToAgent(
  fromAgentId: string,
  toAgentId: string,
  message: string,
  chatId: string,
  sessionId?: string,
): Promise<string> {
  const config = getAgentConfig(toAgentId);
  if (!config) {
    return `⚠️ Agent "${toAgentId}" not found. Available: ${loadAgentConfigs().map(c => c.id).join(', ')}`;
  }

  const taskId = insertInterAgentTask({
    from_agent_id: fromAgentId,
    to_agent_id: toAgentId,
    task: message,
    status: 'pending',
  });

  logToHiveMind({
    agent_id: fromAgentId,
    chat_id: chatId,
    event_type: 'delegation',
    payload: JSON.stringify({ to: toAgentId, task: message.slice(0, 200), taskId }),
  });

  try {
    db.prepare('UPDATE inter_agent_tasks SET status=? WHERE id=?').run('running', taskId);
    const systemPrompt = config.claudeMdPath
      ? (() => { try { return readFileSync(config.claudeMdPath, 'utf-8'); } catch { return undefined; } })()
      : undefined;

    const result = await runAgentWithRetry({
      message,
      agentId: toAgentId,
      sessionId,
      cwd: config.cwd,
      systemPrompt,
      model: config.model,
    });

    const resultText = result.text ?? '';
    db.prepare('UPDATE inter_agent_tasks SET status=?, result=? WHERE id=?')
      .run('done', resultText.slice(0, 2000), taskId);

    logToHiveMind({
      agent_id: toAgentId,
      chat_id: chatId,
      event_type: 'delegation_result',
      payload: JSON.stringify({ taskId, preview: resultText.slice(0, 200) }),
    });

    return resultText;
  } catch (e) {
    db.prepare('UPDATE inter_agent_tasks SET status=?, result=? WHERE id=?')
      .run('error', String(e), taskId);
    logger.warn({ e: String(e) }, 'delegation failed');
    return `❌ Agent "${toAgentId}" failed: ${String(e).slice(0, 200)}`;
  }
}

export function listAgents(): Array<{ id: string; color: string }> {
  return loadAgentConfigs().map(c => ({ id: c.id, color: assignColor(c.id) }));
}

export function formatAgentTag(agentId: string): string {
  const color = assignColor(agentId);
  return `[${agentId}]`;
}
