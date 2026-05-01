#!/usr/bin/env node
// CLI bridge called by War Room Python subprocess
// Usage: node agent-voice-bridge.js --agent <id> --message <text> [--quick]
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { runAgentWithRetry } from './agent.js';
import { getDefaultAgent } from './agent-config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function parseArgs(): { agentId: string; message: string; quick: boolean } {
  const args = process.argv.slice(2);
  let agentId = '';
  let message = '';
  let quick = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--agent' && args[i + 1]) agentId = args[++i];
    else if (args[i] === '--message' && args[i + 1]) message = args[++i];
    else if (args[i] === '--quick') quick = true;
  }

  return { agentId: agentId || getDefaultAgent()?.id || 'main', message, quick };
}

async function main() {
  // Strip Claude Code env vars to prevent interference
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('CLAUDE_CODE_')) delete process.env[key];
  }

  const { agentId, message, quick } = parseArgs();

  if (!message) {
    process.stdout.write(JSON.stringify({ error: 'No message provided' }));
    process.exit(1);
  }

  try {
    const result = await runAgentWithRetry({
      message: quick ? `[BRIEF] ${message}` : message,
      agentId,
      maxTurns: quick ? 3 : undefined,
    });

    const response = quick ? (result.text ?? '').slice(0, 300) : (result.text ?? '');
    process.stdout.write(JSON.stringify({ text: response, agentId }));
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: String(e) }));
    process.exit(1);
  }
}

main().catch(e => {
  process.stdout.write(JSON.stringify({ error: String(e) }));
  process.exit(1);
});
