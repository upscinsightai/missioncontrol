import { GROQ_API_KEYS } from './config.js';
import { logger } from './logger.js';
import https from 'https';

let currentKeyIndex = 0;
const failedKeys = new Set<string>();

function getNextKey(): string | null {
  const available = GROQ_API_KEYS.filter((k) => !failedKeys.has(k));
  if (available.length === 0) {
    // Reset failed keys and try again from scratch
    failedKeys.clear();
    return GROQ_API_KEYS[0] ?? null;
  }
  // Rotate through available keys
  const key = available[currentKeyIndex % available.length];
  currentKeyIndex = (currentKeyIndex + 1) % available.length;
  return key ?? null;
}

function markKeyFailed(key: string): void {
  failedKeys.add(key);
  logger.warn({ keyPrefix: key.slice(0, 12) + '...' }, 'Groq key marked failed, rotating');
}

function isRateLimitError(status: number): boolean {
  return status === 429 || status === 503;
}

interface GroqResponse<T> {
  data?: T;
  error?: string;
  status: number;
}

async function groqRequest<T>(
  path: string,
  body: string | Buffer,
  contentType: string,
  key: string,
): Promise<GroqResponse<T>> {
  return new Promise((resolve) => {
    const options = {
      hostname: 'api.groq.com',
      path,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': contentType,
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf-8');
        try {
          const parsed = JSON.parse(raw) as T;
          resolve({ data: parsed, status: res.statusCode ?? 200 });
        } catch {
          resolve({ error: raw, status: res.statusCode ?? 500 });
        }
      });
    });

    req.on('error', () => resolve({ error: 'network error', status: 0 }));
    if (typeof body === 'string') req.write(body);
    else req.write(body);
    req.end();
  });
}

export async function groqTranscribe(audioPath: string, audioBuffer?: Buffer): Promise<string | null> {
  const { readFile } = await import('fs/promises');
  const data = audioBuffer ?? await readFile(audioPath).catch(() => null);
  if (!data) return null;

  const filename = audioPath.split(/[/\\]/).pop() ?? 'audio.ogg';
  const boundary = `----GroqBoundary${Date.now()}`;
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: audio/ogg\r\n\r\n`
  );
  const modelPart = Buffer.from(
    `\r\n--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\nwhisper-large-v3\r\n--${boundary}--\r\n`
  );
  const body = Buffer.concat([header, data, modelPart]);

  // Try each key with fallback
  for (let attempt = 0; attempt < GROQ_API_KEYS.length; attempt++) {
    const key = getNextKey();
    if (!key) break;

    const result = await groqRequest<{ text?: string }>(
      '/openai/v1/audio/transcriptions',
      body,
      `multipart/form-data; boundary=${boundary}`,
      key,
    );

    if (result.data?.text) {
      logger.info({ keyPrefix: key.slice(0, 12) + '...' }, 'Groq STT success');
      return result.data.text;
    }

    if (isRateLimitError(result.status)) {
      markKeyFailed(key);
      continue;
    }

    logger.warn({ status: result.status, error: result.error?.slice(0, 100) }, 'Groq STT failed');
    break;
  }

  return null;
}

export async function groqChatCompletion(
  messages: Array<{ role: string; content: string }>,
  model = 'llama-3.1-70b-versatile',
): Promise<string | null> {
  const body = JSON.stringify({ model, messages, max_tokens: 1024 });

  for (let attempt = 0; attempt < GROQ_API_KEYS.length; attempt++) {
    const key = getNextKey();
    if (!key) break;

    const result = await groqRequest<{ choices?: Array<{ message?: { content?: string } }> }>(
      '/openai/v1/chat/completions',
      body,
      'application/json',
      key,
    );

    if (result.data?.choices?.[0]?.message?.content) {
      return result.data.choices[0].message.content;
    }

    if (isRateLimitError(result.status)) {
      markKeyFailed(key);
      continue;
    }

    break;
  }

  return null;
}

export function getGroqKeyCount(): number {
  return GROQ_API_KEYS.length;
}

export function getAvailableGroqKeys(): number {
  return GROQ_API_KEYS.filter((k) => !failedKeys.has(k)).length;
}
