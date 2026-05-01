import { describe, it, expect } from 'vitest';
import { scanForSecrets } from '../src/exfiltration-guard.js';

describe('scanForSecrets', () => {
  it('passes clean text unchanged', () => {
    const result = scanForSecrets('Hello, this is a normal message.');
    expect(result.clean).toBe('Hello, this is a normal message.');
    expect(result.leaked).toHaveLength(0);
  });

  it('redacts Anthropic API keys', () => {
    const result = scanForSecrets('Here is my key: sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890');
    expect(result.clean).toContain('[REDACTED]');
    expect(result.leaked.length).toBeGreaterThan(0);
  });

  it('redacts AWS access keys', () => {
    const result = scanForSecrets('AWS key: AKIAIOSFODNN7EXAMPLE');
    expect(result.clean).toContain('[REDACTED]');
  });

  it('does not redact code in fenced blocks', () => {
    const text = '```\nconst key = "sk-ant-test123456789";\n```';
    const result = scanForSecrets(text);
    expect(result.leaked).toHaveLength(0);
  });

  it('redacts GitHub tokens', () => {
    const result = scanForSecrets('token: ghp_abcdefghijklmnopqrstuvwxyz1234567890abc');
    expect(result.clean).toContain('[REDACTED]');
  });
});
