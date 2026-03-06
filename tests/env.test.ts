import { describe, it, expect, vi } from 'vitest';
import { handleEnvCommand } from '../src/commands/env';
import * as child_process from 'child_process';
import * as fs from 'fs';

// We mock readFileSync and existsSync heavily for this test
vi.mock('fs', async () => {
    const actualFs = await vi.importActual<typeof import('fs')>('fs');
    return {
        ...actualFs,
        existsSync: vi.fn(),
        readFileSync: vi.fn()
    };
});

vi.mock('child_process', () => ({
    execFileSync: vi.fn()
}));

const mockExistsSync = fs.existsSync as any;
const mockReadFileSync = fs.readFileSync as any;
const mockExecFileSync = child_process.execFileSync as any;

describe('Env Command', () => {
    it('should detect pnpm and frameworks', () => {
        // Setup virtual filesystem
        mockExistsSync.mockImplementation((path: string) => {
            if (path.includes('package.json')) return true;
            if (path.includes('pnpm-lock.yaml')) return true;
            if (path.includes('.git')) return true;
            return false;
        });

        mockReadFileSync.mockImplementation((path: string) => {
            if (path.includes('package.json')) {
                return JSON.stringify({
                    name: 'test-app',
                    engines: { node: '>=18' },
                    dependencies: { next: '14.0.0', react: '18.0.0' },
                    devDependencies: { vitest: '1.0.0' }
                });
            }
            return '';
        });

        mockExecFileSync.mockImplementation((cmd: string, args: string[]) => {
            if (cmd === 'pnpm' && args.includes('--version')) return '9.1.0\n';
            if (cmd === 'git' && args.includes('rev-parse')) return 'main\n';
            if (cmd === 'git' && args.includes('--porcelain')) return ' M file.ts\n';
            return '';
        });

        const result = handleEnvCommand();

        // Assertions
        expect(result.packageManager.name).toBe('pnpm');
        expect(result.packageManager.version).toBe('9.1.0');
        expect(result.frameworks).toContain('next');
        expect(result.frameworks).toContain('react');

        // Test framework inference
        expect(result.testFramework?.name).toBe('vitest');
        expect(result.testFramework?.runCommand).toContain('vitest run');

        // Git detection
        expect(result.git.branch).toBe('main');
        expect(result.git.hasUncommitted).toBe(true);
    });
});
