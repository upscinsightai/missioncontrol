import { readEnvFile, PROJECT_ROOT } from './env.js';
import { join } from 'node:path';

const env = readEnvFile();

export { PROJECT_ROOT };
export const STORE_DIR = join(PROJECT_ROOT, 'store');
export const UPLOADS_DIR = join(PROJECT_ROOT, 'workspace', 'uploads');

// ===== Telegram =====
export const TELEGRAM_BOT_TOKEN = env['TELEGRAM_BOT_TOKEN'] ?? '';
export const ALLOWED_CHAT_ID = env['ALLOWED_CHAT_ID'] ?? '';
export const ADMIN_CHAT_ID = env['ADMIN_CHAT_ID'] ?? env['ALLOWED_CHAT_ID'] ?? '';
export const MAX_MESSAGE_LENGTH = 4096;
export const TYPING_REFRESH_MS = 4000;

// ===== Agent SDK =====
export const AGENT_TIMEOUT_MS = Number(env['AGENT_TIMEOUT_MS'] ?? 900000);
export const AGENT_MAX_TURNS = Number(env['AGENT_MAX_TURNS'] ?? 30);
export const SHOW_COST_FOOTER = (env['SHOW_COST_FOOTER'] ?? 'compact') as 'compact' | 'verbose' | 'cost' | 'full' | 'off';
export const STREAM_STRATEGY = (env['STREAM_STRATEGY'] ?? 'off') as 'global-throttle' | 'single-agent-only' | 'off';
export const DEFAULT_MODEL = env['DEFAULT_MODEL'] ?? 'claude-sonnet-4-6';

// ===== Memory =====
export const GOOGLE_API_KEY = env['GOOGLE_API_KEY'] ?? '';
export const CONSOLIDATION_INTERVAL_MS = 30 * 60 * 1000;
export const MEMORY_NUDGE_INTERVAL_TURNS = Number(env['MEMORY_NUDGE_INTERVAL_TURNS'] ?? 10);
export const MEMORY_NUDGE_INTERVAL_HOURS = Number(env['MEMORY_NUDGE_INTERVAL_HOURS'] ?? 2);
export const MEMORY_DEDUP_THRESHOLD = 0.85;
export const MEMORY_SEMANTIC_THRESHOLD = 0.3;
export const MEMORY_IMPORTANCE_THRESHOLD = 0.5;

// ===== Custom AI Router =====
export const ROUTER_BASE_URL = env['ROUTER_BASE_URL'] ?? '';
export const ROUTER_API_KEY = env['ROUTER_API_KEY'] ?? '';
export const ROUTER_EMBED_MODEL = env['ROUTER_EMBED_MODEL'] ?? 'gemini/gemini-embedding-2-preview';
export const ROUTER_TTS_MODEL = env['ROUTER_TTS_MODEL'] ?? 'google-tts/en';
export const ROUTER_IMAGE_MODEL = env['ROUTER_IMAGE_MODEL'] ?? 'cx/gpt-5.4-image';

// ===== Voice =====
export const GROQ_API_KEY = env['GROQ_API_KEY'] ?? '';
export const GROQ_API_KEYS: string[] = [1, 2, 3, 4, 5, 6, 7]
  .map((i) => env[i === 1 ? 'GROQ_API_KEY' : `GROQ_API_KEY_${i}`] ?? '')
  .filter(Boolean);
export const WHISPER_MODEL_PATH = env['WHISPER_MODEL_PATH'] ?? '';
export const ELEVENLABS_API_KEY = env['ELEVENLABS_API_KEY'] ?? '';
export const ELEVENLABS_VOICE_ID = env['ELEVENLABS_VOICE_ID'] ?? '';
export const KOKORO_URL = env['KOKORO_URL'] ?? 'localhost:8880';
export const KOKORO_VOICE = env['KOKORO_VOICE'] ?? 'af_heart';

// ===== War Room =====
export const WARROOM_ENABLED = (env['WARROOM_ENABLED'] ?? 'false').toLowerCase() === 'true';
export const WARROOM_MODE = (env['WARROOM_MODE'] ?? 'live') as 'live' | 'legacy';
export const WARROOM_PORT = 7860;
export const DEEPGRAM_API_KEY = env['DEEPGRAM_API_KEY'] ?? '';
export const CARTESIA_API_KEY = env['CARTESIA_API_KEY'] ?? '';

// ===== Dashboard =====
export const DASHBOARD_TOKEN = env['DASHBOARD_TOKEN'] ?? '';
export const DASHBOARD_PORT = Number(env['DASHBOARD_PORT'] ?? 3141);

// ===== Security =====
export const SECURITY_PIN_HASH = env['SECURITY_PIN_HASH'] ?? '';
export const IDLE_LOCK_MINUTES = Number(env['IDLE_LOCK_MINUTES'] ?? 30);
export const EMERGENCY_KILL_PHRASE = env['EMERGENCY_KILL_PHRASE'] ?? '';

// ===== Multi-agent =====
export const CLAUDECLAW_AGENT_ID = env['CLAUDECLAW_AGENT_ID'] ?? process.env.CLAUDECLAW_AGENT_ID ?? '';
export const CLAUDECLAW_CONFIG = env['CLAUDECLAW_CONFIG'] ?? '';
export const AGENT_ID = CLAUDECLAW_AGENT_ID || 'main';

// ===== Meeting Bot =====
export const PIKA_API_KEY = env['PIKA_API_KEY'] ?? '';
export const RECALL_API_KEY = env['RECALL_API_KEY'] ?? '';

// ===== Agent overrides =====
export interface AgentOverrides {
  model?: string;
  timeoutMs?: number;
  maxTurns?: number;
  cwd?: string;
  systemPrompt?: string;
  telegramToken?: string;
}

const overrides: AgentOverrides = {};

export function setAgentOverrides(o: Partial<AgentOverrides>): void {
  Object.assign(overrides, o);
}

export function getAgentOverrides(): AgentOverrides {
  return { ...overrides };
}
