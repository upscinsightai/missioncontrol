import { getGemini, GEMINI_EMBED_MODEL } from './gemini.js';
import { routerEmbed } from './router-client.js';
import { logger } from './logger.js';

export async function generateEmbedding(text: string): Promise<number[] | null> {
  // Primary: custom router (gemini-embedding-2-preview via 9router)
  const routerResult = await routerEmbed(text);
  if (routerResult) return routerResult;

  // Fallback: direct Gemini API
  const client = getGemini();
  if (!client) return null;
  try {
    const res = await client.models.embedContent({
      model: GEMINI_EMBED_MODEL,
      contents: text,
    } as any);
    const vec = (res as any)?.embeddings?.[0]?.values ?? (res as any)?.embedding?.values;
    return Array.isArray(vec) ? vec : null;
  } catch (e) {
    logger.warn({ e: String(e) }, 'embedding failed (both router and Gemini)');
    return null;
  }
}

export function encodeEmbedding(vec: number[]): Buffer {
  const buf = Buffer.alloc(vec.length * 4);
  for (let i = 0; i < vec.length; i++) buf.writeFloatLE(vec[i]!, i * 4);
  return buf;
}

export function decodeEmbedding(buf: Buffer): number[] {
  const out: number[] = [];
  for (let i = 0; i < buf.length; i += 4) out.push(buf.readFloatLE(i));
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < len; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
    na += (a[i] ?? 0) * (a[i] ?? 0);
    nb += (b[i] ?? 0) * (b[i] ?? 0);
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
