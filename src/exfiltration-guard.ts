import { readEnvFile } from './env.js';

const PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'anthropic_key', re: /sk-ant-[a-zA-Z0-9_-]{20,}/g },
  { name: 'openai_key', re: /sk-[a-zA-Z0-9]{32,}/g },
  { name: 'generic_sk', re: /\bsk-[a-zA-Z0-9]{20,}\b/g },
  { name: 'slack_token', re: /xox[bp]-[a-zA-Z0-9-]+/g },
  { name: 'github_token', re: /gh[po]_[a-zA-Z0-9]{20,}/g },
  { name: 'aws_access_key', re: /AKIA[0-9A-Z]{16}/g },
  { name: 'telegram_bot_token', re: /[0-9]{8,10}:[a-zA-Z0-9_-]{35}/g },
  { name: 'google_api_key', re: /AIza[0-9A-Za-z_-]{35}/g },
  { name: 'stripe_live', re: /sk_live_[a-zA-Z0-9]{24,}/g },
  { name: 'stripe_test', re: /sk_test_[a-zA-Z0-9]{24,}/g },
  { name: 'twilio_key', re: /SK[0-9a-fA-F]{32}/g },
  { name: 'sendgrid_key', re: /SG\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9_-]{43}/g },
  { name: 'mailgun_key', re: /key-[a-zA-Z0-9]{32}/g },
  { name: 'firebase', re: /AAAA[a-zA-Z0-9_-]{7}:[a-zA-Z0-9_-]{140,}/g },
  { name: 'private_key', re: /-----BEGIN (?:RSA |EC |DSA )?PRIVATE KEY-----[\s\S]+?-----END/g },
  { name: 'long_hex', re: /\b[0-9a-fA-F]{41,}\b/g },
];

const SENSITIVE_NAME_RE = /(KEY|TOKEN|SECRET|PASSWORD)/i;

function maskCodeBlocks(text: string): { masked: string; restore: (s: string) => string } {
  const blocks: string[] = [];
  const masked = text.replace(/```[\s\S]*?```/g, (m) => {
    blocks.push(m);
    return `CODEBLOCK${blocks.length - 1}`;
  });
  return {
    masked,
    restore: (s) => s.replace(/CODEBLOCK(\d+)/g, (_, i) => blocks[Number(i)] ?? ''),
  };
}

export function scanForSecrets(text: string): { clean: string; leaked: string[] } {
  const leaked = new Set<string>();
  const { masked, restore } = maskCodeBlocks(text);
  let cleaned = masked;
  for (const { name, re } of PATTERNS) {
    cleaned = cleaned.replace(re, () => {
      leaked.add(name);
      return '[REDACTED]';
    });
  }
  const env = readEnvFile();
  for (const [k, v] of Object.entries(env)) {
    if (!v || v.length < 8) continue;
    if (!SENSITIVE_NAME_RE.test(k)) continue;
    if (cleaned.includes(v)) {
      cleaned = cleaned.split(v).join('[REDACTED]');
      leaked.add(`env:${k}`);
    }
    const b64 = Buffer.from(v).toString('base64');
    if (b64.length >= 12 && cleaned.includes(b64)) {
      cleaned = cleaned.split(b64).join('[REDACTED]');
      leaked.add(`env:${k}:base64`);
    }
    const url = encodeURIComponent(v);
    if (url !== v && cleaned.includes(url)) {
      cleaned = cleaned.split(url).join('[REDACTED]');
      leaked.add(`env:${k}:urlenc`);
    }
  }
  return { clean: restore(cleaned), leaked: Array.from(leaked) };
}
