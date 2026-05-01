import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { writeFileSync, existsSync, rmSync, readFileSync, mkdirSync } from 'fs';
import { createBot, setupBot } from './bot.js';
import { initDb, runSalienceDecay } from './db.js';
import { startConsolidationLoop, stopConsolidationLoop } from './memory-consolidate.js';
import { startScheduler, stopScheduler } from './scheduler.js';
import { logger } from './logger.js';
import { STORE_DIR, AGENT_ID, WARROOM_ENABLED, DASHBOARD_TOKEN } from './config.js';
import { ensureUploadsDir } from './media.js';
import { spawn, ChildProcess } from 'child_process';
import { resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const LOCK_FILE = join(STORE_DIR, `${AGENT_ID}.lock`);
const SALIENCE_DECAY_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24h

// Resolve agent ID from CLI args
function resolveAgentId(): string {
  const agentFlag = process.argv.indexOf('--agent');
  if (agentFlag !== -1 && process.argv[agentFlag + 1]) {
    return process.argv[agentFlag + 1];
  }
  return AGENT_ID;
}

// ─── Lock file ────────────────────────────────────────────────────────────────
function acquireLock(): void {
  if (existsSync(LOCK_FILE)) {
    const raw = (readFileSync(LOCK_FILE, 'utf-8') || '').trim();
    const [pidStr, hostStr] = raw.split('@');
    const pid = parseInt(pidStr || '0', 10);
    const host = hostStr ?? '';
    const sameHost = host === '' || host === (process.env['HOSTNAME'] ?? '');
    if (pid && pid !== process.pid && sameHost) {
      try {
        process.kill(pid, 0);
        const cmd = (() => {
          try { return readFileSync(`/proc/${pid}/cmdline`, 'utf-8'); }
          catch { return ''; }
        })();
        if (cmd.includes('node')) {
          logger.error({ lockFile: LOCK_FILE, pid }, 'Another instance is running. Exiting.');
          process.exit(1);
        }
        logger.warn({ pid, cmd: cmd.slice(0, 60) }, 'Lock pid alive but not our process, reclaiming');
      } catch {
        logger.warn({ pid }, 'Stale lock file, proceeding');
      }
    } else if (!sameHost) {
      logger.warn({ pid, host }, 'Lock from different host/container, reclaiming');
    }
  }
  mkdirSync(STORE_DIR, { recursive: true });
  writeFileSync(LOCK_FILE, `${process.pid}@${process.env['HOSTNAME'] ?? ''}`);
}

function releaseLock(): void {
  try { rmSync(LOCK_FILE); } catch {}
}

// ─── War Room supervisor ──────────────────────────────────────────────────────
let warroomProc: ChildProcess | null = null;
let warroomRestarts = 0;
const MAX_WARROOM_RESTARTS = 5;
const WARROOM_BACKOFF_BASE_MS = 2000;

function startWarRoom(): void {
  if (!WARROOM_ENABLED) return;
  const warroomDir = resolve(__dirname, '..', 'warroom');
  const serverPy = join(warroomDir, 'server.py');
  if (!existsSync(serverPy)) {
    logger.warn('warroom/server.py not found, skipping War Room');
    return;
  }

  const proc = spawn('python', [serverPy], {
    cwd: warroomDir,
    stdio: 'inherit',
    env: { ...process.env },
  });

  warroomProc = proc;
  logger.info({ pid: proc.pid }, 'War Room started');

  proc.on('exit', (code) => {
    logger.warn({ code, restarts: warroomRestarts }, 'War Room exited');
    warroomProc = null;
    if (warroomRestarts < MAX_WARROOM_RESTARTS) {
      const delay = WARROOM_BACKOFF_BASE_MS * Math.pow(2, warroomRestarts);
      warroomRestarts++;
      setTimeout(startWarRoom, delay);
    } else {
      logger.error('War Room max restarts reached, giving up');
    }
  });
}

function stopWarRoom(): void {
  if (warroomProc) {
    warroomProc.kill('SIGTERM');
    warroomProc = null;
  }
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
async function startDashboard(): Promise<void> {
  if (!DASHBOARD_TOKEN) return;
  try {
    const { startDashboardServer } = await import('./dashboard.js');
    await startDashboardServer();
  } catch (e) {
    logger.warn({ e: String(e) }, 'Dashboard failed to start');
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  const agentId = resolveAgentId();

  acquireLock();
  logger.info({ agentId, pid: process.pid }, 'ClaudeClaw OS starting');

  // Init storage
  mkdirSync(STORE_DIR, { recursive: true });
  await ensureUploadsDir();
  initDb();

  // Start background jobs
  startConsolidationLoop(agentId);
  startScheduler(agentId);

  // Salience decay — run once daily
  setInterval(() => {
    runSalienceDecay(agentId);
  }, SALIENCE_DECAY_INTERVAL_MS);
  runSalienceDecay(agentId); // run on startup too

  // Start dashboard
  await startDashboard();

  // Start War Room if enabled
  startWarRoom();

  // Create and start bot
  const bot = createBot();
  setupBot(bot, agentId);

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutdown signal received');
    stopScheduler();
    stopConsolidationLoop();
    stopWarRoom();
    releaseLock();
    await bot.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => { void shutdown('SIGINT'); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.on('uncaughtException', (e) => {
    logger.fatal({ e: String(e) }, 'uncaught exception');
    releaseLock();
    process.exit(1);
  });
  process.on('unhandledRejection', (e) => {
    logger.error({ e: String(e) }, 'unhandled rejection');
  });

  logger.info({ agentId }, 'Starting bot polling...');
  await bot.start({
    onStart: (info) => logger.info({ username: info.username }, 'Bot online'),
  });
}

main().catch((e) => {
  logger.fatal({ e: String(e) }, 'startup failed');
  process.exit(1);
});
