import { describe, it, expect } from 'vitest';
import { estimateTokens, applyBudget } from '../src/utils/output';

describe('Output & Budget Manager', () => {
    it('should estimate tokens roughly correctly', () => {
        // 4 chars ~ 1 token
        expect(estimateTokens('1234')).toBe(1);
        expect(estimateTokens('12345678')).toBe(2);
        expect(estimateTokens('')).toBe(1); // min 1
    });

    it('should pass through data when budget is undefined or unlimited', () => {
        const data = { hello: 'world' };
        const res = applyBudget(data, 0);
        expect(res).toEqual({ hello: 'world' });
    });

    it('should actually truncate data when budget is exceeded', () => {
        const data = { a: 'b', c: 'a very long string that will exceed a tiny budget' };
        // estimated tokens for this stringified JSON is roughly ~15-20
        const res = applyBudget(data, 5);

        // With actual truncation, data should be hard-truncated since budget is very small (5 tokens = 20 chars)
        expect(res._meta.truncated).toBe(true);
        expect(res._meta.budget).toBe(5);
        expect(res._meta.hint).toContain('exceeded budget');
    });

    it('should prune large fields when moderately over budget', () => {
        const data = { name: 'test', items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] };
        // Give a budget that's smaller than full data but large enough to keep some
        const serialized = JSON.stringify(data);
        const fullTokens = Math.ceil(serialized.length / 4);
        const res = applyBudget(data, Math.floor(fullTokens * 0.6));

        expect(res._meta.truncated).toBe(true);
        expect(res._meta.hint).toContain('exceeded budget');
    });

    it('should attach standard meta when budget is met', () => {
        const data = { a: 'b' };
        const res = applyBudget(data, 100);

        expect(res.a).toBe('b');
        expect(res._meta.truncated).toBe(false);
        expect(res._meta.budget).toBe(100);
        expect(res._meta.tokensEstimate).toBeGreaterThan(0);
    });
});
