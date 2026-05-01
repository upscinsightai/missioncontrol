import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { homedir } from 'node:os';
import { PROJECT_ROOT, CLAUDECLAW_CONFIG, DEFAULT_MODEL } from './config.js';
import { readEnvFile } from './env.js';

export interface AgentConfig {
  id: string;
  name: string;
  description?: string;
  model?: string;
  telegramToken?: string;
  cwd: string;
  claudeMdPath: string;
  mcpAllowlist?: string[];
  personality?: string;
  color?: string;
}

export const AGENT_ID_RE = /^[a-z][a-z0-9_-]{0,29}$/;

function externalRoot(): string {
  return CLAUDECLAW_CONFIG || join(homedir(), '.claudeclaw');
}

export function resolveAgentDir(agentId: string): string {
  const ext = join(externalRoot(), 'agents', agentId);
  if (existsSync(ext)) return ext;
  return join(PROJECT_ROOT, 'agents', agentId);
}

export function resolveAgentClaudeMd(agentId: string): string {
  const dir = resolveAgentDir(agentId);
  const candidate = join(dir, 'CLAUDE.md');
  if (existsSync(candidate)) return candidate;
  return join(PROJECT_ROOT, 'CLAUDE.md');
}

function loadAgentYaml(agentId: string): Partial<AgentConfig> | null {
  const dir = resolveAgentDir(agentId);
  const yml = join(dir, 'agent.yaml');
  if (!existsSync(yml)) return null;
  try {
    const parsed = yaml.load(readFileSync(yml, 'utf8')) as any;
    return {
      id: parsed.id ?? agentId,
      name: parsed.name ?? agentId,
      description: parsed.description ?? parsed.personality,
      model: parsed.model,
      cwd: parsed.cwd ? (parsed.cwd === '.' ? PROJECT_ROOT : parsed.cwd) : dir,
      mcpAllowlist: parsed.mcp_servers ?? parsed.mcpAllowlist,
      personality: parsed.personality,
      color: parsed.color,
    };
  } catch {
    return null;
  }
}

export function getAgentConfig(agentId: string): AgentConfig | undefined {
  if (!AGENT_ID_RE.test(agentId)) return undefined;
  const env = readEnvFile();
  const yml = loadAgentYaml(agentId);
  if (!yml && agentId !== 'main') return undefined;
  const tokenKey = `${agentId.toUpperCase()}_TELEGRAM_TOKEN`;
  return {
    id: agentId,
    name: yml?.name ?? agentId,
    description: yml?.description,
    model: yml?.model ?? DEFAULT_MODEL,
    telegramToken: env[tokenKey] ?? (agentId === 'main' ? env['TELEGRAM_BOT_TOKEN'] : ''),
    cwd: yml?.cwd ?? PROJECT_ROOT,
    claudeMdPath: resolveAgentClaudeMd(agentId),
    mcpAllowlist: yml?.mcpAllowlist,
    personality: yml?.personality,
    color: yml?.color,
  };
}

export function loadAgentConfigs(): AgentConfig[] {
  const result: AgentConfig[] = [];
  const dirs: string[] = [];
  const ext = join(externalRoot(), 'agents');
  const local = join(PROJECT_ROOT, 'agents');
  for (const root of [ext, local]) {
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) {
      if (name.startsWith('_')) continue;
      const p = join(root, name);
      try {
        if (statSync(p).isDirectory() && AGENT_ID_RE.test(name) && !dirs.includes(name)) {
          dirs.push(name);
        }
      } catch {}
    }
  }
  if (dirs.length === 0) {
    const cfg = getAgentConfig('main');
    if (cfg) result.push(cfg);
    return result;
  }
  for (const id of dirs) {
    const cfg = getAgentConfig(id);
    if (cfg) result.push(cfg);
  }
  return result;
}

export function getDefaultAgent(): AgentConfig {
  return getAgentConfig('main') ?? {
    id: 'main',
    name: 'Main',
    model: DEFAULT_MODEL,
    cwd: PROJECT_ROOT,
    claudeMdPath: join(PROJECT_ROOT, 'CLAUDE.md'),
  };
}
