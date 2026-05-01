import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { execSync } from 'node:child_process';
import { SECURITY_PIN_HASH, IDLE_LOCK_MINUTES, EMERGENCY_KILL_PHRASE } from './config.js';
import { setLocked, isSystemLocked, touchActivity } from './state.js';
import { insertAuditEntry, getAuditEntries } from './db.js';
import { logger } from './logger.js';

export function setPinHash(pin: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = createHash('sha256').update(salt + pin).digest('hex');
  return `${salt}:${hash}`;
}

export function verifyPin(input: string, storedHash: string): boolean {
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash) return false;
  const candidate = createHash('sha256').update(salt + input).digest('hex');
  try {
    return timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

let idleTimer: NodeJS.Timeout | null = null;

export function resetIdleTimer(): void {
  if (idleTimer) clearTimeout(idleTimer);
  if (!SECURITY_PIN_HASH) return;
  idleTimer = setTimeout(() => lock(), IDLE_LOCK_MINUTES * 60 * 1000);
  touchActivity();
}

export function lock(): void {
  setLocked(true);
  void auditLog(null, null, 'lock', 'idle or manual', false);
}

export function unlock(pin: string, chatId?: string): boolean {
  if (!SECURITY_PIN_HASH) return true;
  const ok = verifyPin(pin, SECURITY_PIN_HASH);
  if (ok) {
    setLocked(false);
    resetIdleTimer();
    void auditLog(null, chatId ?? null, 'unlock', 'pin accepted', false);
  } else {
    void auditLog(null, chatId ?? null, 'unlock', 'pin rejected', true);
  }
  return ok;
}

export function isLocked(): boolean {
  if (!SECURITY_PIN_HASH) return false;
  return isSystemLocked();
}

export function checkKillPhrase(text: string): boolean {
  if (!EMERGENCY_KILL_PHRASE) return false;
  if (text.trim().toLowerCase() !== EMERGENCY_KILL_PHRASE.trim().toLowerCase()) return false;
  void auditLog(null, null, 'kill', 'emergency kill phrase triggered', false);
  try {
    if (process.platform === 'darwin') {
      execSync(`launchctl list | grep com.claudeclaw | awk '{print $3}' | xargs -I {} launchctl stop {}`, { stdio: 'ignore' });
    } else if (process.platform === 'linux') {
      execSync(`systemctl --user list-units --type=service --no-legend 'claudeclaw-*' | awk '{print $1}' | xargs -r -I {} systemctl --user stop {}`, { stdio: 'ignore' });
    }
  } catch (e) {
    logger.warn({ e: String(e) }, 'kill: service stop failed');
  }
  setTimeout(() => process.exit(1), 200);
  return true;
}

export async function auditLog(agentId: string | null, chatId: string | null, action: string, detail: string, blocked: boolean): Promise<void> {
  insertAuditEntry({
    agent_id: agentId ?? undefined,
    chat_id: chatId ?? undefined,
    action,
    detail,
    blocked,
  });
}

export async function getAuditLog(agentId: string | undefined, limit: number): Promise<any[]> {
  return getAuditEntries(agentId, limit);
}

export function isPinEntry(text: string): boolean {
  return /^\d{4,12}$/.test(text.trim());
}
