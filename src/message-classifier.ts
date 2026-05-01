export type MessageComplexity = 'simple' | 'complex';

const SIMPLE_TOKENS = new Set([
  'ok', 'okay', 'k', 'kk', 'yes', 'no', 'yeah', 'yep', 'nope',
  'thanks', 'thank you', 'ty', 'thx', 'got it', 'gotit', 'cool',
  'nice', 'good', 'great', 'sure', 'fine', 'right', 'true', 'false',
]);

const EMOJI_RE = /^[\p{Emoji}\s]+$/u;

export function classifyMessage(text: string): MessageComplexity {
  const t = text.trim().toLowerCase();
  if (!t) return 'simple';
  if (t.length <= 3) return 'simple';
  if (SIMPLE_TOKENS.has(t)) return 'simple';
  if (EMOJI_RE.test(t)) return 'simple';
  const words = t.split(/\s+/);
  if (words.length === 1 && t.length < 12) return 'simple';
  return 'complex';
}
