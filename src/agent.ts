import { query } from '@anthropic-ai/claude-agent-sdk';
import { AGENT_MAX_TURNS, AGENT_TIMEOUT_MS, DEFAULT_MODEL, PROJECT_ROOT, getAgentOverrides } from './config.js';
import { logger } from './logger.js';
import { classifyError } from './errors.js';

export interface AgentOptions {
  message: string;
  sessionId?: string;
  agentId?: string;
  cwd?: string;
  systemPrompt?: string;
  model?: string;
  onTyping?: () => void;
  maxTurns?: number;
}

export interface AgentResult {
  text: string | null;
  newSessionId?: string;
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
}

export async function runAgent(opts: AgentOptions): Promise<AgentResult> {
  const overrides = getAgentOverrides();
  const cwd = opts.cwd ?? overrides.cwd ?? PROJECT_ROOT;
  const maxTurns = opts.maxTurns ?? overrides.maxTurns ?? AGENT_MAX_TURNS;
  const model = opts.model ?? overrides.model ?? DEFAULT_MODEL;
  const timeoutMs = overrides.timeoutMs ?? AGENT_TIMEOUT_MS;

  const typingInterval = opts.onTyping ? setInterval(opts.onTyping, 4000) : null;
  let timeoutHandle: NodeJS.Timeout | null = null;

  try {
    const queryOpts: any = {
      cwd,
      permissionMode: 'bypassPermissions',
      maxTurns,
      model,
      settingSources: ['project', 'user'],
    };
    if (opts.sessionId) queryOpts.resume = opts.sessionId;
    if (opts.systemPrompt) queryOpts.appendSystemPrompt = opts.systemPrompt;

    const iter = query({ prompt: opts.message, options: queryOpts });

    let result: AgentResult = { text: null, model };
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error('agent timeout')), timeoutMs);
    });

    const consume = async (): Promise<AgentResult> => {
      for await (const msg of iter as any) {
        if (msg?.type === 'system' && msg?.subtype === 'init' && msg?.session_id) {
          result.newSessionId = msg.session_id;
        }
        if (msg?.type === 'result') {
          result.text = msg.result ?? null;
          result.inputTokens = msg.usage?.input_tokens ?? 0;
          result.outputTokens = msg.usage?.output_tokens ?? 0;
          if (msg.session_id) result.newSessionId = msg.session_id;
          if (msg.model) result.model = msg.model;
        }
      }
      return result;
    };

    return await Promise.race([consume(), timeoutPromise]);
  } finally {
    if (typingInterval) clearInterval(typingInterval);
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

export async function runAgentWithRetry(opts: AgentOptions, maxRetries: number = 2): Promise<AgentResult> {
  let lastErr: Error | null = null;
  let currentOpts = { ...opts };
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await runAgent(currentOpts);
    } catch (err: any) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      const { category, recovery } = classifyError(lastErr);
      logger.warn({ attempt, category, msg: lastErr.message }, 'agent error');
      if (!recovery.shouldRetry || attempt === maxRetries) throw lastErr;
      if (recovery.shouldNewChat) currentOpts = { ...currentOpts, sessionId: undefined };
      if (recovery.shouldSwitchModel) currentOpts = { ...currentOpts, model: 'claude-haiku-4-5-20251001' };
      if (recovery.retryAfterMs > 0) await new Promise((r) => setTimeout(r, recovery.retryAfterMs));
    }
  }
  throw lastErr ?? new Error('agent failed');
}
