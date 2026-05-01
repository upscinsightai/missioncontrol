import { GoogleGenAI } from '@google/genai';
import { GOOGLE_API_KEY } from './config.js';
import { logger } from './logger.js';

let _client: GoogleGenAI | null = null;

export function getGemini(): GoogleGenAI | null {
  if (!GOOGLE_API_KEY) return null;
  if (!_client) _client = new GoogleGenAI({ apiKey: GOOGLE_API_KEY });
  return _client;
}

export const GEMINI_MODEL = 'gemini-3-flash-preview';
export const GEMINI_EMBED_MODEL = 'gemini-embedding-001';

export async function geminiJSON<T = any>(prompt: string, schemaHint?: string): Promise<T | null> {
  const client = getGemini();
  if (!client) return null;
  try {
    const fullPrompt = schemaHint ? `${prompt}\n\nReturn ONLY valid JSON matching this schema: ${schemaHint}` : prompt;
    const res = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: fullPrompt,
      config: { responseMimeType: 'application/json' },
    } as any);
    const text = (res as any)?.text ?? (res as any)?.response?.text ?? '';
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch (e) {
    logger.warn({ e: String(e) }, 'gemini JSON call failed');
    return null;
  }
}
