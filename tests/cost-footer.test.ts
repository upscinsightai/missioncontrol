import { describe, it, expect } from 'vitest';
import { formatCostFooter } from '../src/cost-footer.js';

describe('formatCostFooter', () => {
  it('compact mode shows model name', () => {
    const result = formatCostFooter('claude-sonnet-4-6-20260514', 1000, 500, 'compact');
    expect(result).toContain('sonnet-4-6');
  });

  it('off mode returns empty string', () => {
    const result = formatCostFooter('claude-opus-4-7', 1000, 500, 'off');
    expect(result).toBe('');
  });

  it('verbose mode includes token counts', () => {
    const result = formatCostFooter('claude-opus-4-7', 2000, 1000, 'verbose');
    expect(result).toContain('in');
    expect(result).toContain('out');
    expect(result).toContain('2.0k');
  });
});
