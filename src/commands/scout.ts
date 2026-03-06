import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { handleEnvCommand } from './env';
import { handleTreeCommand } from './tree';
import { handleDiffCommand } from './diff';

export function handleScoutCommand(budget?: number): any {
    const result: any = {};
    const cwd = process.cwd();

    // 1. Env (Always)
    try {
        result.env = handleEnvCommand();
    } catch (e: any) {
        result.env = { error: e.message };
    }

    // 2. Tree (Always, depth=2)
    try {
        // If a global budget is set, allocate approximately half of it to the tree
        // since tree and diff are typically the largest components.
        const treeBudget = budget ? Math.floor(budget * 0.5) : undefined;
        result.tree = handleTreeCommand(['--depth=2'], treeBudget);
    } catch (e: any) {
        result.tree = { error: e.message };
    }

    // 3. Readme
    const readmePaths = ['README.md', 'Readme.md', 'readme.md'];
    let readmeFound = false;
    for (const p of readmePaths) {
        const fullPath = join(cwd, p);
        if (existsSync(fullPath)) {
            try {
                const content = readFileSync(fullPath, 'utf-8');
                const lines = content.split('\n');
                // Truncate to first 60 lines for a quick summary
                if (lines.length > 60) {
                    result.readme = lines.slice(0, 60).join('\n') + '\n...[TRUNCATED TO 60 LINES]';
                } else {
                    result.readme = content;
                }
                readmeFound = true;
                break;
            } catch {
                // ignore
            }
        }
    }
    if (!readmeFound) result.readme = null;

    // 4. Agent Rules
    const rulePaths = ['.cursorrules', 'CLAUDE.md', 'AGENTS.md', '.github/copilot-instructions.md'];
    let rulesFound = false;
    for (const p of rulePaths) {
        const fullPath = join(cwd, p);
        if (existsSync(fullPath)) {
            try {
                result.agentRules = {
                    source: p,
                    // Limit rules to 500 lines to prevent runaway tokens, though usually they are small
                    content: readFileSync(fullPath, 'utf-8').split('\n').slice(0, 500).join('\n')
                };
                rulesFound = true;
                break;
            } catch {
                // ignore
            }
        }
    }
    if (!rulesFound) result.agentRules = null;

    // 5. Diff (Stat only, no full diff payload to save tokens in a generic scout)
    try {
        const diffRes = handleDiffCommand([], undefined);
        // Remove the full diffs if they somehow got in
        delete diffRes.stagedDiff;
        delete diffRes.unstagedDiff;
        result.diff = diffRes;
    } catch (e: any) {
        // Expected to fail cleanly if not a git repository
        result.diff = null;
    }

    // 6. Workspaces
    if (result.env && result.env.workspaces) {
        result.workspaces = result.env.workspaces;
    } else {
        result.workspaces = null;
    }

    return result;
}
