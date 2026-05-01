#!/usr/bin/env node
import * as readline from 'readline';
import { createAgent } from './agent-create.js';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q: string): Promise<string> => new Promise(resolve => rl.question(q, resolve));

async function main() {
  console.log('\n🤖 ClaudeClaw Agent Creation Wizard\n');

  const id = await ask('Agent ID (lowercase, e.g. "research"): ');
  const name = await ask('Display name (e.g. "Research Agent"): ');
  const role = await ask('Role description: ');
  const token = await ask('Telegram bot token: ');
  const model = await ask('Model (Enter for default claude-sonnet-4-6): ');

  rl.close();

  const result = await createAgent({
    id: id.trim(),
    name: name.trim(),
    role: role.trim(),
    token: token.trim(),
    model: model.trim() || undefined,
  });

  if (result.success) {
    console.log(`\n✅ ${result.message}`);
    console.log(`\nTo start: npm run agent:start -- --agent ${id.trim()}`);
  } else {
    console.error(`\n❌ ${result.message}`);
    process.exit(1);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
