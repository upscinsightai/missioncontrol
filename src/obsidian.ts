import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readEnvFile } from './env.js';

export function getObsidianContext(): string | null {
  const vault = readEnvFile()['OBSIDIAN_VAULT_PATH'];
  if (!vault || !existsSync(vault)) return null;
  const recent: Array<{ path: string; mtime: number }> = [];
  function walk(dir: string, depth: number): void {
    if (depth > 3) return;
    try {
      for (const name of readdirSync(dir)) {
        if (name.startsWith('.')) continue;
        const p = join(dir, name);
        const s = statSync(p);
        if (s.isDirectory()) walk(p, depth + 1);
        else if (name.endsWith('.md')) recent.push({ path: p, mtime: s.mtimeMs });
      }
    } catch {}
  }
  walk(vault, 0);
  recent.sort((a, b) => b.mtime - a.mtime);
  const top = recent.slice(0, 5);
  if (top.length === 0) return null;
  const parts = top.map((f) => {
    try {
      const text = readFileSync(f.path, 'utf8').slice(0, 1000);
      return `## ${f.path}\n${text}`;
    } catch {
      return null;
    }
  }).filter(Boolean);
  return parts.length ? parts.join('\n\n') : null;
}
