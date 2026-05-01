/**
 * Client for the 9router OpenAI-compatible AI gateway.
 * Handles embeddings, TTS, and image generation.
 */
import { ROUTER_BASE_URL, ROUTER_API_KEY, ROUTER_EMBED_MODEL, ROUTER_TTS_MODEL, ROUTER_IMAGE_MODEL } from './config.js';
import { logger } from './logger.js';
import https from 'https';
import http from 'http';
import { URL } from 'url';

function isAvailable(): boolean {
  return !!(ROUTER_BASE_URL && ROUTER_API_KEY);
}

function request(path: string, body: string, accept = 'application/json'): Promise<{ status: number; data: Buffer }> {
  return new Promise((resolve, reject) => {
    // Directly concatenate so /v1 is preserved
    const fullUrl = ROUTER_BASE_URL.replace(/\/$/, '') + path;
    const url = new URL(fullUrl);
    const proto = url.protocol === 'https:' ? https : http;
    const bodyBuf = Buffer.from(body, 'utf-8');

    const req = proto.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname + (url.search || ''),
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          Accept: accept,
          'Content-Length': bodyBuf.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode ?? 200, data: Buffer.concat(chunks) }));
      }
    );
    req.on('error', reject);
    req.write(bodyBuf);
    req.end();
  });
}

// ─── Embeddings ───────────────────────────────────────────────────────────────

export async function routerEmbed(text: string): Promise<number[] | null> {
  if (!isAvailable()) return null;
  try {
    const body = JSON.stringify({ model: ROUTER_EMBED_MODEL, input: text });
    const res = await request('/embeddings', body);
    if (res.status !== 200) {
      logger.warn({ status: res.status }, 'router embed failed');
      return null;
    }
    const parsed = JSON.parse(res.data.toString('utf-8'));
    const vec = parsed?.data?.[0]?.embedding ?? parsed?.embedding;
    return Array.isArray(vec) ? vec : null;
  } catch (e) {
    logger.warn({ e: String(e) }, 'router embed error');
    return null;
  }
}

// ─── TTS ──────────────────────────────────────────────────────────────────────

export async function routerTTS(text: string): Promise<Buffer | null> {
  if (!isAvailable()) return null;
  try {
    const body = JSON.stringify({ model: ROUTER_TTS_MODEL, input: text.slice(0, 4096) });
    const res = await request('/audio/speech', body, 'audio/mpeg');
    if (res.status !== 200 || res.data.length < 100) {
      logger.warn({ status: res.status, size: res.data.length }, 'router TTS failed');
      return null;
    }
    return res.data;
  } catch (e) {
    logger.warn({ e: String(e) }, 'router TTS error');
    return null;
  }
}

// ─── Image generation ─────────────────────────────────────────────────────────

export interface ImageGenResult {
  url?: string;
  b64_json?: string;
}

export async function routerGenerateImage(
  prompt: string,
  opts: { size?: string; quality?: string; background?: string } = {}
): Promise<ImageGenResult | null> {
  if (!isAvailable()) return null;
  try {
    const body = JSON.stringify({
      model: ROUTER_IMAGE_MODEL,
      prompt,
      n: 1,
      size: opts.size ?? 'auto',
      quality: opts.quality ?? 'auto',
      background: opts.background ?? 'auto',
      image_detail: 'high',
      output_format: 'png',
    });
    const res = await request('/images/generations', body);
    if (res.status !== 200) {
      logger.warn({ status: res.status }, 'router image gen failed');
      return null;
    }
    const parsed = JSON.parse(res.data.toString('utf-8'));
    const item = parsed?.data?.[0];
    if (!item) return null;
    return { url: item.url, b64_json: item.b64_json };
  } catch (e) {
    logger.warn({ e: String(e) }, 'router image gen error');
    return null;
  }
}

export { isAvailable as isRouterAvailable };
