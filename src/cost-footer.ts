import { SHOW_COST_FOOTER } from './config.js';

export type CostFooterMode = 'compact' | 'verbose' | 'cost' | 'full' | 'off';

const PRICING: Record<string, { in: number; out: number }> = {
  'sonnet-4': { in: 3, out: 15 },
  'sonnet-4-6': { in: 3, out: 15 },
  'opus-4': { in: 15, out: 75 },
  'opus-4-7': { in: 15, out: 75 },
  'haiku-4-5': { in: 1, out: 5 },
};

function shortModel(model: string): string {
  return model
    .replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
    .replace(/-preview$/, '');
}

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k';
  return String(n);
}

function estimateCost(model: string, input: number, output: number): number {
  const key = shortModel(model);
  const p = PRICING[key] ?? PRICING['sonnet-4'];
  return (input * p.in + output * p.out) / 1_000_000;
}

export function formatCostFooter(
  model: string,
  inputTokens: number,
  outputTokens: number,
  mode?: CostFooterMode
): string {
  const m = mode ?? SHOW_COST_FOOTER;
  if (m === 'off') return '';
  const short = shortModel(model);
  if (m === 'compact') return `\n\n[${short}]`;
  const tokens = `${fmtTokens(inputTokens)} in / ${fmtTokens(outputTokens)} out`;
  const cost = `~$${estimateCost(model, inputTokens, outputTokens).toFixed(2)}`;
  if (m === 'verbose') return `\n\n[${short} | ${tokens}]`;
  if (m === 'cost') return `\n\n[${short} | ${cost}]`;
  return `\n\n[${short} | ${tokens} | ${cost}]`;
}
