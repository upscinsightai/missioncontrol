import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const PROJECT_ROOT = resolve(__dirname, '..');

let cache: Record<string, string> | null = null;

export function readEnvFile(keys?: string[]): Record<string, string> {
  if (cache === null) {
    cache = {};
    const envPath = resolve(PROJECT_ROOT, '.env');
    if (existsSync(envPath)) {
      try {
        const content = readFileSync(envPath, 'utf8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eq = trimmed.indexOf('=');
          if (eq < 0) continue;
          const key = trimmed.slice(0, eq).trim();
          let val = trimmed.slice(eq + 1).trim();
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
          }
          cache[key] = val;
        }
      } catch {
        // never throw
      }
    }
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === 'string' && v !== '' && cache[k] === undefined) {
        cache[k] = v;
      }
    }
  }
  if (!keys) return { ...cache };
  const out: Record<string, string> = {};
  for (const k of keys) if (cache[k] !== undefined) out[k] = cache[k];
  return out;
}

export function clearEnvCache(): void {
  cache = null;
}
