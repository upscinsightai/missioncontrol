import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { resolveAgentDir } from './agent-config.js';
import { AGENT_ID_REGEX, MAX_AGENTS, assignColor } from './orchestrator.js';
import { loadAgentConfigs } from './agent-config.js';
import { logger } from './logger.js';
import https from 'https';

interface AgentCreateOpts {
  id: string;
  name: string;
  role: string;
  token: string;
  model?: string;
  allowedTools?: string[];
}

async function validateTelegramToken(token: string): Promise<{ ok: boolean; username?: string }> {
  return new Promise((resolve) => {
    https.get(`https://api.telegram.org/bot${token}/getMe`, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ ok: parsed.ok, username: parsed.result?.username });
        } catch {
          resolve({ ok: false });
        }
      });
    }).on('error', () => resolve({ ok: false }));
  });
}

export async function createAgent(opts: AgentCreateOpts): Promise<{ success: boolean; message: string }> {
  if (!AGENT_ID_REGEX.test(opts.id)) {
    return { success: false, message: `Invalid agent ID. Must match: ${AGENT_ID_REGEX.source}` };
  }

  const existing = loadAgentConfigs();
  if (existing.length >= MAX_AGENTS) {
    return { success: false, message: `Max agents (${MAX_AGENTS}) reached.` };
  }
  if (existing.find(c => c.id === opts.id)) {
    return { success: false, message: `Agent "${opts.id}" already exists.` };
  }

  const validation = await validateTelegramToken(opts.token);
  if (!validation.ok) {
    return { success: false, message: 'Invalid Telegram token — getMe check failed.' };
  }

  const agentDir = resolveAgentDir(opts.id);
  await mkdir(agentDir, { recursive: true });

  const agentYaml = `id: ${opts.id}
name: ${opts.name}
role: ${opts.role}
model: ${opts.model ?? 'claude-sonnet-4-6'}
token_env: AGENT_${opts.id.toUpperCase()}_TOKEN
mcp_servers:
  allowed: [filesystem, bash]
`;

  const claudeMd = `# ${opts.name}

You are ${opts.name}, a specialized AI agent in the ClaudeClaw OS system.

## Role
${opts.role}

## Agent ID
${opts.id}

## Guidelines
- Focus on your specialized role
- Collaborate with other agents via the hive mind
- Be concise and action-oriented
- Report completion status clearly
`;

  await writeFile(join(agentDir, 'agent.yaml'), agentYaml);
  await writeFile(join(agentDir, 'CLAUDE.md'), claudeMd);

  logger.info({ agentId: opts.id, telegramUsername: validation.username }, 'agent created');
  return {
    success: true,
    message: `Agent "${opts.id}" created (@${validation.username}). Set AGENT_${opts.id.toUpperCase()}_TOKEN=${opts.token} in .env`,
  };
}
