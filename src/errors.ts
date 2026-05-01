export type ErrorCategory =
  | 'auth'
  | 'rate_limit'
  | 'context_exhausted'
  | 'timeout'
  | 'subprocess_crash'
  | 'network'
  | 'billing'
  | 'overloaded'
  | 'unknown';

export interface ErrorRecovery {
  shouldRetry: boolean;
  shouldNewChat: boolean;
  shouldSwitchModel: boolean;
  retryAfterMs: number;
  userMessage: string;
}

const PATTERNS: Array<{ category: ErrorCategory; patterns: RegExp[] }> = [
  { category: 'auth', patterns: [/unauthorized/i, /\b401\b/, /invalid api key/i, /authentication/i] },
  { category: 'rate_limit', patterns: [/rate limit/i, /\b429\b/, /too many requests/i] },
  { category: 'context_exhausted', patterns: [/context window/i, /max tokens/i, /context length/i, /prompt is too long/i] },
  { category: 'timeout', patterns: [/timeout/i, /timed out/i, /etimedout/i] },
  { category: 'subprocess_crash', patterns: [/subprocess/i, /process exited/i, /spawn .* enoent/i] },
  { category: 'network', patterns: [/econnrefused/i, /enotfound/i, /network/i, /fetch failed/i] },
  { category: 'billing', patterns: [/billing/i, /quota/i, /payment required/i, /\b402\b/] },
  { category: 'overloaded', patterns: [/overloaded/i, /\b503\b/, /service unavailable/i] },
];

const RECOVERY: Record<ErrorCategory, ErrorRecovery> = {
  auth: { shouldRetry: false, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 0, userMessage: 'Authentication failed. Check your API key.' },
  rate_limit: { shouldRetry: true, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 30000, userMessage: 'Rate limited. Retrying in 30s.' },
  context_exhausted: { shouldRetry: true, shouldNewChat: true, shouldSwitchModel: false, retryAfterMs: 0, userMessage: 'Context exhausted. Starting fresh chat.' },
  timeout: { shouldRetry: true, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 5000, userMessage: 'Timed out. Retrying.' },
  subprocess_crash: { shouldRetry: true, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 2000, userMessage: 'Subprocess crashed. Retrying.' },
  network: { shouldRetry: true, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 5000, userMessage: 'Network issue. Retrying.' },
  billing: { shouldRetry: false, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 0, userMessage: 'Billing/quota error. Check your account.' },
  overloaded: { shouldRetry: true, shouldNewChat: false, shouldSwitchModel: true, retryAfterMs: 10000, userMessage: 'Service overloaded. Retrying with fallback model.' },
  unknown: { shouldRetry: true, shouldNewChat: false, shouldSwitchModel: false, retryAfterMs: 3000, userMessage: 'Unexpected error. Retrying.' },
};

export function classifyError(error: Error | string): { category: ErrorCategory; recovery: ErrorRecovery } {
  const text = typeof error === 'string' ? error : (error.message + ' ' + (error.stack ?? ''));
  for (const { category, patterns } of PATTERNS) {
    if (patterns.some((p) => p.test(text))) {
      return { category, recovery: RECOVERY[category] };
    }
  }
  return { category: 'unknown', recovery: RECOVERY.unknown };
}
