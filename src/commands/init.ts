import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

export function handleInitCommand(args: string[]): any {
    let format: string | null = null;
    for (const arg of args) {
        if (arg.startsWith('--format=')) {
            format = arg.split('=')[1];
        }
    }

    const cwd = process.cwd();

    const injectTemplate = `
<!-- ai-xray:start -->
## Project Context Protocol (powered by ai-xray)

Before modifying this project, gather context by running:
  npx ai-xray scout --budget=2000

When debugging a failing test:
  npx ai-xray read <file> --lines=<error-range>

Before committing changes:
  npx ai-xray diff --full
<!-- ai-xray:end -->
`;

    const filesToSearch = [
        'AGENTS.md',
        'CLAUDE.md',
        '.cursorrules',
        '.github/copilot-instructions.md'
    ];

    let targetFile = 'AGENTS.md'; // Default fallback

    if (format) {
        if (format === 'claude') targetFile = 'CLAUDE.md';
        else if (format === 'cursorrules') targetFile = '.cursorrules';
        else if (format === 'agents') targetFile = 'AGENTS.md';
        else throw new Error(`Unknown format: ${format}`);
    } else {
        // Smart Detection
        for (const f of filesToSearch) {
            if (existsSync(join(cwd, f))) {
                targetFile = f;
                break;
            }
        }
    }

    const targetPath = join(cwd, targetFile);
    let action = 'created';
    let linesAdded = injectTemplate.trim().split('\n').length;

    if (existsSync(targetPath)) {
        const existingContent = readFileSync(targetPath, 'utf-8');
        if (existingContent.includes('<!-- ai-xray:start -->')) {
            return {
                action: 'skipped',
                target: targetFile,
                reason: 'Already injected'
            };
        } else {
            writeFileSync(targetPath, existingContent + '\n' + injectTemplate.trim() + '\n', 'utf-8');
            action = 'injected';
        }
    } else {
        // In creation mode, maybe add a generic title
        const content = `# AI Agent Rules\n\n${injectTemplate.trim()}\n`;
        writeFileSync(targetPath, content, 'utf-8');
        linesAdded = content.trim().split('\n').length;
    }

    return {
        action,
        target: targetFile,
        linesAdded,
        marker: 'ai-xray:start'
    };
}
