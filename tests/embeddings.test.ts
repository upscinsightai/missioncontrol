import { describe, it, expect } from 'vitest';
import { cosineSimilarity, encodeEmbedding, decodeEmbedding } from '../src/embeddings.js';

describe('cosineSimilarity', () => {
  it('returns 1 for identical vectors', () => {
    const v = [1, 0, 0, 1];
    expect(cosineSimilarity(v, v)).toBeCloseTo(1.0);
  });

  it('returns 0 for orthogonal vectors', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0.0);
  });

  it('returns -1 for opposite vectors', () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1.0);
  });

  it('handles zero vectors without throwing', () => {
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
  });
});

describe('embedding encode/decode roundtrip', () => {
  it('preserves values within float32 precision', () => {
    const vec = [0.1, 0.5, -0.3, 0.9, 0.0];
    const buf = encodeEmbedding(vec);
    const out = decodeEmbedding(buf);
    expect(out).toHaveLength(vec.length);
    for (let i = 0; i < vec.length; i++) {
      expect(out[i]).toBeCloseTo(vec[i], 5);
    }
  });
});
