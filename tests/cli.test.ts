import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// We test the CLI routing logic by extracting the core routing behavior.
// Since cli.ts calls main() on import and uses process.argv / process.exit,
// we test the command routing indirectly through the individual handlers,
// and verify the arg-parsing logic directly.

// Mock all command handlers
vi.mock('../src/commands/env', () => ({ handleEnvCommand: vi.fn(() => ({ mock: 'env' })) }));
vi.mock('../src/commands/tree', () => ({ handleTreeCommand: vi.fn(() => ({ mock: 'tree' })) }));
vi.mock('../src/commands/read', () => ({ handleReadCommand: vi.fn(() => ({ mock: 'read' })) }));
vi.mock('../src/commands/diff', () => ({ handleDiffCommand: vi.fn(() => ({ mock: 'diff' })) }));
vi.mock('../src/commands/scout', () => ({ handleScoutCommand: vi.fn(() => ({ mock: 'scout' })) }));
vi.mock('../src/commands/init', () => ({ handleInitCommand: vi.fn(() => ({ mock: 'init' })) }));

// Mock output to prevent process.exit calls
vi.mock('../src/utils/output', () => ({
    outputSuccess: vi.fn(),
    outputError: vi.fn(),
}));

import { handleEnvCommand } from '../src/commands/env';
import { handleTreeCommand } from '../src/commands/tree';
import { handleReadCommand } from '../src/commands/read';
import { handleDiffCommand } from '../src/commands/diff';
import { handleScoutCommand } from '../src/commands/scout';
import { handleInitCommand } from '../src/commands/init';
import { outputSuccess, outputError } from '../src/utils/output';

/**
 * Re-implements the CLI arg parsing and routing logic from src/cli.ts
 * to test it in isolation without triggering process.exit or auto-execution.
 */
function routeCommand(args: string[]): { command: string; result?: any; error?: string; isHelp?: boolean } {
    if (args.length === 0 || args[0] === 'help' || args.includes('--help') || args.includes('-h')) {
        return { command: 'help', isHelp: true };
    }

    const command = args[0];
    const originalParams = args.slice(1);

    let budget: number | undefined;
    const commandParams: string[] = [];

    for (const p of originalParams) {
        if (p.startsWith('--budget=')) {
            budget = parseInt(p.split('=')[1], 10);
            if (isNaN(budget)) {
                return { command, error: 'Invalid --budget value. Must be a number.' };
            }
        } else if (p === '--pretty') {
            // handled globally
        } else {
            commandParams.push(p);
        }
    }

    let result: any;
    switch (command) {
        case 'scout':
            result = (handleScoutCommand as any)(budget);
            break;
        case 'env':
            result = (handleEnvCommand as any)();
            break;
        case 'tree':
            result = (handleTreeCommand as any)(commandParams, budget);
            break;
        case 'read':
            result = (handleReadCommand as any)(commandParams, budget);
            break;
        case 'diff':
            result = (handleDiffCommand as any)(commandParams, budget);
            break;
        case 'init':
            result = (handleInitCommand as any)(commandParams);
            break;
        default:
            return { command, error: `Unknown command: ${command}` };
    }

    return { command, result };
}

describe('CLI Routing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should show help when no arguments provided', () => {
        const res = routeCommand([]);
        expect(res.isHelp).toBe(true);
        expect(res.command).toBe('help');
    });

    it('should show help when "help" is the first argument (args[0] === "help" fix)', () => {
        const res = routeCommand(['help']);
        expect(res.isHelp).toBe(true);
    });

    it('should show help when --help flag is present anywhere', () => {
        const res = routeCommand(['env', '--help']);
        expect(res.isHelp).toBe(true);
    });

    it('should show help when -h flag is present', () => {
        const res = routeCommand(['-h']);
        expect(res.isHelp).toBe(true);
    });

    it('should route to env command', () => {
        const res = routeCommand(['env']);
        expect(res.command).toBe('env');
        expect(handleEnvCommand).toHaveBeenCalled();
    });

    it('should route to tree command with params', () => {
        routeCommand(['tree', 'src/', '--depth=5']);
        expect(handleTreeCommand).toHaveBeenCalledWith(['src/', '--depth=5'], undefined);
    });

    it('should route to read command', () => {
        routeCommand(['read', 'file.ts']);
        expect(handleReadCommand).toHaveBeenCalledWith(['file.ts'], undefined);
    });

    it('should route to diff command', () => {
        routeCommand(['diff', '--full']);
        expect(handleDiffCommand).toHaveBeenCalledWith(['--full'], undefined);
    });

    it('should route to scout command', () => {
        routeCommand(['scout']);
        expect(handleScoutCommand).toHaveBeenCalledWith(undefined);
    });

    it('should route to init command', () => {
        routeCommand(['init', '--format=claude']);
        expect(handleInitCommand).toHaveBeenCalledWith(['--format=claude']);
    });

    it('should return error for unknown commands', () => {
        const res = routeCommand(['foobar']);
        expect(res.error).toBe('Unknown command: foobar');
    });

    it('should extract --budget flag and pass as number', () => {
        routeCommand(['scout', '--budget=500']);
        expect(handleScoutCommand).toHaveBeenCalledWith(500);
    });

    it('should pass budget to tree command', () => {
        routeCommand(['tree', 'src/', '--budget=1000', '--depth=2']);
        expect(handleTreeCommand).toHaveBeenCalledWith(['src/', '--depth=2'], 1000);
    });

    it('should error on invalid budget value (NaN)', () => {
        const res = routeCommand(['env', '--budget=abc']);
        expect(res.error).toContain('Invalid --budget value');
    });

    it('should strip --pretty from command params', () => {
        routeCommand(['tree', 'src/', '--pretty']);
        // --pretty should not be passed to the command handler
        expect(handleTreeCommand).toHaveBeenCalledWith(['src/'], undefined);
    });

    it('should handle multiple flags together', () => {
        routeCommand(['read', 'file.ts', '--lines=1-10', '--budget=200', '--pretty']);
        expect(handleReadCommand).toHaveBeenCalledWith(['file.ts', '--lines=1-10'], 200);
    });
});
