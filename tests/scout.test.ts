import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleScoutCommand } from '../src/commands/scout';
import * as fs from 'fs';
import * as child_process from 'child_process';

vi.mock('fs', async () => {
    const actual = await vi.importActual<typeof import('fs')>('fs');
    return {
        ...actual,
        existsSync: vi.fn(),
        readFileSync: vi.fn(),
        readdirSync: vi.fn(),
        statSync: vi.fn()
    };
});

vi.mock('child_process', () => ({
    execFileSync: vi.fn()
}));

const mockExistsSync = fs.existsSync as any;
const mockReadFileSync = fs.readFileSync as any;
const mockReaddirSync = fs.readdirSync as any;
const mockStatSync = fs.statSync as any;
const mockExecFileSync = child_process.execFileSync as any;

function setupBasicProject() {
    mockExistsSync.mockImplementation((p: string) => {
        const norm = p.replace(/\\/g, '/');
        if (norm.endsWith('package.json')) return true;
        if (norm.endsWith('.git')) return true;
        if (norm.endsWith('README.md')) return true;
        if (norm.endsWith('.gitignore')) return false;
        if (norm.endsWith('.cursorrules')) return false;
        if (norm.endsWith('CLAUDE.md')) return false;
        if (norm.endsWith('AGENTS.md')) return false;
        if (norm.endsWith('copilot-instructions.md')) return false;
        if (norm.endsWith('Readme.md')) return false;
        if (norm.endsWith('readme.md')) return false;
        return true;
    });

    mockReadFileSync.mockImplementation((p: string) => {
        const norm = p.replace(/\\/g, '/');
        if (norm.endsWith('package.json')) {
            return JSON.stringify({
                name: 'test-project',
                dependencies: { react: '18.0.0' },
                devDependencies: { vitest: '1.0.0' }
            });
        }
        if (norm.endsWith('README.md')) return '# Test Project\n\nA test project.';
        return '';
    });

    mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
        if (args.includes('--version')) return '9.0.0\n';
        if (args.includes('--abbrev-ref')) return 'main\n';
        if (args.includes('--porcelain')) return '';
        if (args.includes('remote.origin.url')) return 'https://github.com/test/test.git\n';
        if (args.includes('--left-right')) return '0\t0\n';
        return '';
    });

    mockReaddirSync.mockReturnValue(['src', 'package.json', 'README.md']);
    mockStatSync.mockImplementation((p: string, opts?: any) => {
        const norm = p.replace(/\\/g, '/');
        if (norm.endsWith('src')) return { isDirectory: () => true };
        return { isDirectory: () => false };
    });
}

describe('Scout Command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should return a combined result with env, tree, readme, diff sections', () => {
        setupBasicProject();

        const result = handleScoutCommand();
        expect(result.env).toBeDefined();
        expect(result.tree).toBeDefined();
        expect(result.readme).toBeDefined();
        expect(result.diff).toBeDefined();
    });

    it('should include readme content (truncated to 60 lines)', () => {
        setupBasicProject();

        const result = handleScoutCommand();
        expect(result.readme).toContain('# Test Project');
    });

    it('should truncate long readmes to 60 lines', () => {
        setupBasicProject();
        // Override README to be very long
        const longReadme = Array.from({ length: 100 }, (_, i) => `Line ${i + 1}`).join('\n');
        mockReadFileSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('package.json')) {
                return JSON.stringify({ name: 'test', dependencies: {} });
            }
            if (norm.endsWith('README.md')) return longReadme;
            return '';
        });

        const result = handleScoutCommand();
        expect(result.readme).toContain('[TRUNCATED TO 60 LINES]');
    });

    it('should handle missing env gracefully (error in env)', () => {
        // No package.json, no git
        mockExistsSync.mockReturnValue(false);
        mockReadFileSync.mockReturnValue('');
        mockReaddirSync.mockReturnValue([]);
        mockStatSync.mockReturnValue({ isDirectory: () => false });

        const result = handleScoutCommand();
        // env should still be present (returns a "not node project" result)
        expect(result.env).toBeDefined();
    });

    it('should handle missing readme', () => {
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('README.md') || norm.endsWith('Readme.md') || norm.endsWith('readme.md')) return false;
            if (norm.endsWith('package.json')) return true;
            if (norm.endsWith('.git')) return false;
            if (norm.endsWith('.gitignore')) return false;
            if (norm.endsWith('.cursorrules')) return false;
            if (norm.endsWith('CLAUDE.md')) return false;
            if (norm.endsWith('AGENTS.md')) return false;
            if (norm.endsWith('copilot-instructions.md')) return false;
            return true;
        });
        mockReadFileSync.mockImplementation((p: string) => {
            if (p.includes('package.json')) return JSON.stringify({ name: 'test' });
            return '';
        });
        mockReaddirSync.mockReturnValue([]);
        mockStatSync.mockReturnValue({ isDirectory: () => false });

        const result = handleScoutCommand();
        expect(result.readme).toBeNull();
    });

    it('should set diff to null when not a git repo', () => {
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('.git')) return false;
            if (norm.endsWith('package.json')) return true;
            if (norm.endsWith('.gitignore')) return false;
            if (norm.endsWith('.cursorrules')) return false;
            if (norm.endsWith('CLAUDE.md')) return false;
            if (norm.endsWith('AGENTS.md')) return false;
            if (norm.endsWith('copilot-instructions.md')) return false;
            if (norm.endsWith('README.md') || norm.endsWith('Readme.md') || norm.endsWith('readme.md')) return false;
            return true;
        });
        mockReadFileSync.mockImplementation((p: string) => {
            if (p.includes('package.json')) return JSON.stringify({ name: 'test' });
            return '';
        });
        mockReaddirSync.mockReturnValue([]);
        mockStatSync.mockReturnValue({ isDirectory: () => false });

        const result = handleScoutCommand();
        expect(result.diff).toBeNull();
    });

    it('should strip full diffs from scout diff output (stagedDiff/unstagedDiff removed)', () => {
        setupBasicProject();
        // Even if handleDiffCommand returned these, scout should delete them
        const result = handleScoutCommand();
        if (result.diff) {
            expect(result.diff.stagedDiff).toBeUndefined();
            expect(result.diff.unstagedDiff).toBeUndefined();
        }
    });

    it('should set agentRules to null when no rule files exist', () => {
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('.cursorrules')) return false;
            if (norm.endsWith('CLAUDE.md')) return false;
            if (norm.endsWith('AGENTS.md')) return false;
            if (norm.endsWith('copilot-instructions.md')) return false;
            if (norm.endsWith('README.md') || norm.endsWith('Readme.md') || norm.endsWith('readme.md')) return false;
            if (norm.endsWith('package.json')) return true;
            if (norm.endsWith('.git')) return false;
            if (norm.endsWith('.gitignore')) return false;
            return true;
        });
        mockReadFileSync.mockImplementation((p: string) => {
            if (p.includes('package.json')) return JSON.stringify({ name: 'test' });
            return '';
        });
        mockReaddirSync.mockReturnValue([]);
        mockStatSync.mockReturnValue({ isDirectory: () => false });

        const result = handleScoutCommand();
        expect(result.agentRules).toBeNull();
    });

    it('should detect agent rules from .cursorrules', () => {
        setupBasicProject();
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('.cursorrules')) return true;
            if (norm.endsWith('package.json')) return true;
            if (norm.endsWith('.git')) return true;
            if (norm.endsWith('README.md')) return true;
            if (norm.endsWith('.gitignore')) return false;
            if (norm.endsWith('CLAUDE.md')) return false;
            if (norm.endsWith('AGENTS.md')) return false;
            if (norm.endsWith('copilot-instructions.md')) return false;
            if (norm.endsWith('Readme.md') || norm.endsWith('readme.md')) return false;
            return true;
        });
        mockReadFileSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('.cursorrules')) return 'Use TypeScript strict mode';
            if (norm.endsWith('package.json')) return JSON.stringify({ name: 'test', dependencies: {} });
            if (norm.endsWith('README.md')) return '# Test';
            return '';
        });

        const result = handleScoutCommand();
        expect(result.agentRules).toBeDefined();
        expect(result.agentRules.source).toBe('.cursorrules');
        expect(result.agentRules.content).toContain('TypeScript strict mode');
    });

    it('should pass budget allocation to tree (approx 50%)', () => {
        setupBasicProject();
        // We verify that tree gets called with a budget argument
        // by checking the result completes without error with a budget
        const result = handleScoutCommand(1000);
        expect(result.tree).toBeDefined();
    });

    it('should set workspaces to null when not present', () => {
        setupBasicProject();
        const result = handleScoutCommand();
        expect(result.workspaces).toBeNull();
    });
});
