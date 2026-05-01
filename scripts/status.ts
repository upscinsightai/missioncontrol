#!/usr/bin/env node
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');
const STORE = join(ROOT, 'store');
const DB_PATH = join(STORE, 'claudeclaw.sqlite');

function checkLockFile(agentId: string): boolean {
  const lockPath = join(STORE, `${agentId}.lock`);
  if (!existsSync(lockPath)) return false;
  const pid = parseInt(readFileSync(lockPath, 'utf-8') || '0', 10);
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  console.log('\n📊 ClaudeClaw OS Status\n');

  const envExists = existsSync(join(ROOT, '.env'));
  const distExists = existsSync(join(ROOT, 'dist', 'index.js'));
  const dbExists = existsSync(DB_PATH);

  console.log(`Environment (.env):  ${envExists ? '✅' : '❌ missing'}`);
  console.log(`Build (dist/):       ${distExists ? '✅' : '❌ not built — run npm run build'}`);
  console.log(`Database:            ${dbExists ? '✅' : '⚠️  not created yet'}`);

  const agents = ['main', 'comms', 'content', 'ops', 'research'];
  console.log('\nAgent processes:');
  for (const a of agents) {
    const running = checkLockFile(a);
    console.log(`  ${a.padEnd(10)} ${running ? '🟢 running' : '⭕ stopped'}`);
  }

  if (dbExists) {
    try {
      const db = new DatabaseSync(DB_PATH, { readOnly: true } as any);
      const msgs = (db.prepare('SELECT COUNT(*) as n FROM conversation_log').get() as any)?.n ?? 0;
      const mems = (db.prepare('SELECT COUNT(*) as n FROM memories').get() as any)?.n ?? 0;
      const tokens = (db.prepare('SELECT SUM(input_tokens+output_tokens) as n FROM token_usage').get() as any)?.n ?? 0;
      console.log('\nDatabase stats:');
      console.log(`  Messages:   ${msgs.toLocaleString()}`);
      console.log(`  Memories:   ${mems.toLocaleString()}`);
      console.log(`  Tokens:     ${tokens ? (tokens / 1000).toFixed(1) + 'K' : '0'}`);
      db.close();
    } catch {}
  }

  console.log('');
}

main().catch(e => { console.error(e); process.exit(1); });
