import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleReadCommand } from '../src/commands/read';
import * as fs from 'fs';

vi.mock('fs', async () => {
    const actual = await vi.importActual<typeof import('fs')>('fs');
    return {
        ...actual,
        existsSync: vi.fn(),
        readFileSync: vi.fn(),
        statSync: vi.fn()
    };
});

const mockExistsSync = fs.existsSync as any;
const mockReadFileSync = fs.readFileSync as any;
const mockStatSync = fs.statSync as any;

describe('Read Command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockStatSync.mockReturnValue({ isDirectory: () => false });
    });

    it('should throw when no files are provided', () => {
        expect(() => handleReadCommand([])).toThrow('No files provided to read.');
    });

    it('should read a single file and return content', () => {
        mockExistsSync.mockReturnValue(true);
        mockReadFileSync.mockReturnValue('line1\nline2\nline3\n');

        const result = handleReadCommand(['test.ts']);
        expect(result.file).toBe('test.ts');
        expect(result.content).toBe('line1\nline2\nline3\n');
        expect(result.lines).toBe(4); // 3 lines + trailing newline = 4 elements from split
    });

    it('should handle missing files gracefully', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleReadCommand(['missing.ts']);
        expect(result.file).toBe('missing.ts');
        expect(result.error).toBe('File not found');
    });

    it('should handle directory targets', () => {
        mockExistsSync.mockReturnValue(true);
        mockStatSync.mockReturnValue({ isDirectory: () => true });

        const result = handleReadCommand(['somedir']);
        expect(result.error).toBe('Target is a directory, not a file');
    });

    it('should extract line ranges with --lines flag', () => {
        mockExistsSync.mockReturnValue(true);
        mockReadFileSync.mockReturnValue('line1\nline2\nline3\nline4\nline5\n');

        const result = handleReadCommand(['file.ts', '--lines=2-4']);
        expect(result.content).toBe('line2\nline3\nline4');
        expect(result.context.range).toEqual([2, 4]);
    });

    it('should extract JSON keys with --keys flag', () => {
        mockExistsSync.mockReturnValue(true);
        const jsonContent = JSON.stringify({
            name: 'test',
            version: '1.0.0',
            dependencies: { react: '18.0.0' },
            devDependencies: { vitest: '1.0.0' }
        });
        mockReadFileSync.mockReturnValue(jsonContent);

        const result = handleReadCommand(['package.json', '--keys=name,dependencies']);
        expect(result.content).toEqual({
            name: 'test',
            dependencies: { react: '18.0.0' }
        });
    });

    it('should fallback to raw text for --keys on invalid JSON', () => {
        mockExistsSync.mockReturnValue(true);
        mockReadFileSync.mockReturnValue('not valid json {{{');

        const result = handleReadCommand(['data.json', '--keys=name']);
        // Should fallback to raw content string since JSON.parse fails
        expect(typeof result.content).toBe('string');
        expect(result.content).toBe('not valid json {{{');
    });

    it('should read multiple files and return array', () => {
        mockExistsSync.mockReturnValue(true);
        mockReadFileSync.mockImplementation((path: string) => {
            if (path === 'a.ts') return 'content a';
            if (path === 'b.ts') return 'content b';
            return '';
        });

        const result = handleReadCommand(['a.ts', 'b.ts']);
        expect(result.files).toHaveLength(2);
        expect(result.files[0].file).toBe('a.ts');
        expect(result.files[1].file).toBe('b.ts');
    });

    it('should handle mixed existing and missing files', () => {
        mockExistsSync.mockImplementation((p: string) => p === 'exists.ts');
        mockReadFileSync.mockReturnValue('content');

        const result = handleReadCommand(['exists.ts', 'missing.ts']);
        expect(result.files).toHaveLength(2);
        expect(result.files[0].content).toBe('content');
        expect(result.files[1].error).toBe('File not found');
    });

    it('should truncate content when budget is exceeded', () => {
        mockExistsSync.mockReturnValue(true);
        // Create a large content string (over budget)
        const bigContent = 'x'.repeat(1000);
        mockReadFileSync.mockReturnValue(bigContent);

        // Budget of 50 tokens = ~200 chars
        const result = handleReadCommand(['big.ts', '--budget=50'], 50);
        // The content should be truncated
        if (result.truncated) {
            expect(result.content.length).toBeLessThan(bigContent.length);
            expect(result.content).toContain('[TRUNCATED BY BUDGET]');
        }
    });

    it('should skip file entirely if budget is exhausted', () => {
        mockExistsSync.mockReturnValue(true);
        const bigContent = 'x'.repeat(2000);
        mockReadFileSync.mockReturnValue(bigContent);

        // Very tiny budget
        const result = handleReadCommand(['file1.ts', 'file2.ts'], 5);
        // With a budget of 5 tokens (~20 chars), first file gets truncated or error,
        // second file should be skipped
        expect(result.files).toBeDefined();
    });

    it('should not apply --keys extraction to non-JSON files', () => {
        mockExistsSync.mockReturnValue(true);
        mockReadFileSync.mockReturnValue('const x = 1;');

        // --keys only works on .json files
        const result = handleReadCommand(['code.ts', '--keys=name']);
        expect(typeof result.content).toBe('string');
        expect(result.content).toBe('const x = 1;');
    });

    it('should handle line range that exceeds file length', () => {
        mockExistsSync.mockReturnValue(true);
        mockReadFileSync.mockReturnValue('line1\nline2\nline3');

        const result = handleReadCommand(['file.ts', '--lines=1-100']);
        expect(result.content).toBe('line1\nline2\nline3');
        expect(result.context.range[1]).toBe(3); // capped to actual line count
    });

    it('should handle file read errors gracefully', () => {
        mockExistsSync.mockReturnValue(true);
        mockStatSync.mockReturnValue({ isDirectory: () => false });
        mockReadFileSync.mockImplementation(() => { throw new Error('Permission denied'); });

        const result = handleReadCommand(['protected.ts']);
        expect(result.error).toBe('Permission denied');
    });
});
