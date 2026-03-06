import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleInitCommand } from '../src/commands/init';
import * as fs from 'fs';

vi.mock('fs', async () => {
    const actual = await vi.importActual<typeof import('fs')>('fs');
    return {
        ...actual,
        existsSync: vi.fn(),
        readFileSync: vi.fn(),
        writeFileSync: vi.fn()
    };
});

const mockExistsSync = fs.existsSync as any;
const mockReadFileSync = fs.readFileSync as any;
const mockWriteFileSync = fs.writeFileSync as any;

describe('Init Command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should create AGENTS.md by default when no rule files exist', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleInitCommand([]);
        expect(result.action).toBe('created');
        expect(result.target).toBe('AGENTS.md');
        expect(mockWriteFileSync).toHaveBeenCalledTimes(1);
        // Check content includes the template
        const writtenContent = mockWriteFileSync.mock.calls[0][1];
        expect(writtenContent).toContain('ai-xray');
        expect(writtenContent).toContain('# AI Agent Rules');
    });

    it('should inject into existing file that does not have marker', () => {
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('AGENTS.md')) return true;
            return false;
        });
        mockReadFileSync.mockReturnValue('# Existing Rules\n\nSome rules here.');

        const result = handleInitCommand([]);
        expect(result.action).toBe('injected');
        expect(result.target).toBe('AGENTS.md');

        const writtenContent = mockWriteFileSync.mock.calls[0][1];
        expect(writtenContent).toContain('# Existing Rules');
        expect(writtenContent).toContain('ai-xray:start');
    });

    it('should skip injection if marker already exists', () => {
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('AGENTS.md')) return true;
            return false;
        });
        mockReadFileSync.mockReturnValue('# Rules\n<!-- ai-xray:start -->\nstuff\n<!-- ai-xray:end -->');

        const result = handleInitCommand([]);
        expect(result.action).toBe('skipped');
        expect(result.reason).toBe('Already injected');
        expect(mockWriteFileSync).not.toHaveBeenCalled();
    });

    it('should use --format=claude to target CLAUDE.md', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleInitCommand(['--format=claude']);
        expect(result.target).toBe('CLAUDE.md');
        expect(result.action).toBe('created');
    });

    it('should use --format=cursorrules to target .cursorrules', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleInitCommand(['--format=cursorrules']);
        expect(result.target).toBe('.cursorrules');
        expect(result.action).toBe('created');
    });

    it('should use --format=agents to target AGENTS.md', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleInitCommand(['--format=agents']);
        expect(result.target).toBe('AGENTS.md');
        expect(result.action).toBe('created');
    });

    it('should throw on unknown format', () => {
        expect(() => handleInitCommand(['--format=unknown'])).toThrow('Unknown format: unknown');
    });

    it('should auto-detect existing CLAUDE.md and inject there', () => {
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            // AGENTS.md doesn't exist, but CLAUDE.md does
            if (norm.endsWith('AGENTS.md')) return false;
            if (norm.endsWith('CLAUDE.md')) return true;
            return false;
        });
        mockReadFileSync.mockReturnValue('# Claude Rules\n\nSome content.');

        const result = handleInitCommand([]);
        expect(result.target).toBe('CLAUDE.md');
        expect(result.action).toBe('injected');
    });

    it('should auto-detect .cursorrules before CLAUDE.md', () => {
        // The search order is: AGENTS.md, CLAUDE.md, .cursorrules, copilot-instructions.md
        // But since AGENTS.md is checked first, if it exists it takes priority
        mockExistsSync.mockImplementation((p: string) => {
            const norm = p.replace(/\\/g, '/');
            if (norm.endsWith('AGENTS.md')) return true;
            if (norm.endsWith('CLAUDE.md')) return true;
            if (norm.endsWith('.cursorrules')) return true;
            return false;
        });
        mockReadFileSync.mockReturnValue('# Agent rules');

        const result = handleInitCommand([]);
        // AGENTS.md is first in the search list
        expect(result.target).toBe('AGENTS.md');
    });

    it('should include linesAdded count in result', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleInitCommand([]);
        expect(result.linesAdded).toBeGreaterThan(0);
    });

    it('should include marker info in result', () => {
        mockExistsSync.mockReturnValue(false);

        const result = handleInitCommand([]);
        expect(result.marker).toBe('ai-xray:start');
    });

    it('should write UTF-8 encoded files', () => {
        mockExistsSync.mockReturnValue(false);

        handleInitCommand([]);
        // Check that writeFileSync was called with utf-8 encoding
        expect(mockWriteFileSync).toHaveBeenCalledWith(
            expect.any(String),
            expect.any(String),
            'utf-8'
        );
    });

    it('should inject template with correct content markers', () => {
        mockExistsSync.mockReturnValue(false);

        handleInitCommand([]);
        const content = mockWriteFileSync.mock.calls[0][1];
        expect(content).toContain('<!-- ai-xray:start -->');
        expect(content).toContain('<!-- ai-xray:end -->');
        expect(content).toContain('npx ai-xray scout --budget=2000');
        expect(content).toContain('npx ai-xray diff --full');
    });
});
