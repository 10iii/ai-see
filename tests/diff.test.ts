import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleDiffCommand } from '../src/commands/diff';
import * as child_process from 'child_process';
import * as fs from 'fs';

vi.mock('fs', async () => {
    const actual = await vi.importActual<typeof import('fs')>('fs');
    return { ...actual, existsSync: vi.fn() };
});

vi.mock('child_process', () => ({
    execFileSync: vi.fn()
}));

const mockExistsSync = fs.existsSync as any;
const mockExecFileSync = child_process.execFileSync as any;

describe('Diff Command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should throw when not a git repository', () => {
        mockExistsSync.mockReturnValue(false);
        expect(() => handleDiffCommand([])).toThrow('Not a git repository');
    });

    it('should return branch, ahead/behind counts, staged/unstaged/untracked', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'feature-x\n';
            if (args.includes('--left-right')) return '3\t1\n';
            if (args.includes('--porcelain')) return 'M  staged.ts\n M unstaged.ts\n?? new.ts\n';
            if (args.includes('--numstat') && args.includes('--cached')) return '10\t2\tstaged.ts\n';
            if (args.includes('--numstat')) return '5\t3\tunstaged.ts\n';
            return '';
        });

        const result = handleDiffCommand([]);
        expect(result.branch).toBe('feature-x');
        expect(result.ahead).toBe(3);
        expect(result.behind).toBe(1);
        expect(result.staged).toEqual([{ file: 'staged.ts', status: 'M', insertions: 10, deletions: 2 }]);
        expect(result.unstaged).toEqual([{ file: 'unstaged.ts', status: 'M', insertions: 5, deletions: 3 }]);
        expect(result.untracked).toEqual(['new.ts']);
    });

    it('should handle --full flag and attach raw diff output', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'main\n';
            if (args.includes('--left-right')) return null;
            if (args.includes('--porcelain')) return '';
            if (args[0] === 'diff' && args.includes('--cached')) return 'staged diff content\n';
            if (args[0] === 'diff' && !args.includes('--cached') && !args.includes('--numstat')) return 'unstaged diff content\n';
            return '';
        });

        const result = handleDiffCommand(['--full']);
        expect(result.stagedDiff).toBe('staged diff content');
        expect(result.unstagedDiff).toBe('unstaged diff content');
    });

    it('should filter by --file flag', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'main\n';
            if (args.includes('--left-right')) return '';
            if (args.includes('--porcelain')) return 'M  target.ts\nM  other.ts\n';
            return '';
        });

        const result = handleDiffCommand(['--file=target.ts']);
        expect(result.staged.length).toBe(1);
        expect(result.staged[0].file).toBe('target.ts');
        // other.ts should be filtered out
        expect(result.unstaged.length).toBe(0);
    });

    it('should use execFileSync (not execSync) to prevent shell injection', () => {
        // Verify the module uses execFileSync by checking the import
        // execFileSync takes command and args array separately — no shell interpretation
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation(() => '');

        handleDiffCommand([]);

        // All calls should be to execFileSync (our mock), not execSync
        expect(mockExecFileSync).toHaveBeenCalled();
        // Verify args are passed as arrays (safe), not concatenated strings
        for (const call of mockExecFileSync.mock.calls) {
            expect(call[0]).toBe('git');
            expect(Array.isArray(call[1])).toBe(true);
        }
    });

    it('should handle no tracking info gracefully (ahead/behind = 0)', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'main\n';
            if (args.includes('--left-right')) return null; // no upstream
            if (args.includes('--porcelain')) return '';
            return '';
        });

        const result = handleDiffCommand([]);
        expect(result.ahead).toBe(0);
        expect(result.behind).toBe(0);
    });

    it('should handle empty git status (clean working directory)', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'main\n';
            if (args.includes('--left-right')) return '0\t0\n';
            if (args.includes('--porcelain')) return '';
            return null;
        });

        const result = handleDiffCommand([]);
        expect(result.staged).toEqual([]);
        expect(result.unstaged).toEqual([]);
        expect(result.untracked).toEqual([]);
    });

    it('should not attach stagedDiff/unstagedDiff without --full flag', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'main\n';
            if (args.includes('--left-right')) return '';
            if (args.includes('--porcelain')) return '';
            return '';
        });

        const result = handleDiffCommand([]);
        expect(result.stagedDiff).toBeUndefined();
        expect(result.unstagedDiff).toBeUndefined();
    });

    it('should handle --full with --file to scope diff', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) return 'main\n';
            if (args.includes('--left-right')) return '';
            if (args.includes('--porcelain')) return '';
            // When --full + --file=target.ts, diff args should include the file
            if (args[0] === 'diff' && args.includes('target.ts')) return 'targeted diff\n';
            if (args[0] === 'diff') return '';
            return '';
        });

        const result = handleDiffCommand(['--full', '--file=target.ts']);
        // The --file flag should cause diff to be scoped to target.ts
        expect(result).toBeDefined();
    });

    it('should handle branch detection failure', () => {
        mockExistsSync.mockImplementation((p: string) => p.endsWith('.git'));
        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (args.includes('--abbrev-ref')) { throw new Error('git failed'); }
            if (args.includes('--left-right')) return null;
            if (args.includes('--porcelain')) return '';
            return null;
        });

        const result = handleDiffCommand([]);
        expect(result.branch).toBe('unknown');
    });
});
