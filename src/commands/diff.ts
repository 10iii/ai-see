import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

const EXEC_TIMEOUT = 10000;

function execSafe(command: string, args: string[]): string | null {
    try {
        return execFileSync(command, args, { stdio: 'pipe', encoding: 'utf-8', timeout: EXEC_TIMEOUT }).trim();
    } catch {
        return null;
    }
}

export function handleDiffCommand(args: string[], budget?: number): any {
    let fullDiff = false;
    let targetFile: string | null = null;

    for (const arg of args) {
        if (arg === '--full') {
            fullDiff = true;
        } else if (arg.startsWith('--file=')) {
            targetFile = arg.split('=')[1];
        }
    }

    const cwd = process.cwd();
    if (!existsSync(join(cwd, '.git'))) {
        throw new Error('Not a git repository');
    }

    const branch = execSafe('git', ['rev-parse', '--abbrev-ref', 'HEAD']) || 'unknown';

    // Get ahead/behind counts (rough fetch is not done here to keep it local/fast)
    let ahead = 0;
    let behind = 0;
    const trackingInfo = execSafe('git', ['rev-list', '--left-right', '--count', 'HEAD...@{u}']);
    if (trackingInfo) {
        const parts = trackingInfo.split('\t');
        if (parts.length === 2) {
            ahead = parseInt(parts[0], 10) || 0;
            behind = parseInt(parts[1], 10) || 0;
        }
    }

    // Parse porcelain status
    const statusOut = execSafe('git', ['status', '--porcelain']);
    const staged: any[] = [];
    const unstaged: any[] = [];
    const untracked: string[] = [];

    if (statusOut) {
        const lines = statusOut.split('\n');
        for (const line of lines) {
            if (!line) continue;
            const x = line[0];
            const y = line[1];
            const file = line.slice(3);

            if (targetFile && file !== targetFile) continue;

            if (x === '?' && y === '?') {
                untracked.push(file);
            } else {
                if (x !== ' ' && x !== '?') {
                    staged.push({ file, status: x });
                }
                if (y !== ' ' && y !== '?') {
                    unstaged.push({ file, status: y });
                }
            }
        }
    }

    // Augment with numstat
    const numStatStaged = execSafe('git', ['diff', '--cached', '--numstat']);
    if (numStatStaged) {
        const lines = numStatStaged.split('\n');
        for (const line of lines) {
            if (!line) continue;
            const [ins, del, file] = line.split('\t');
            const entry = staged.find(s => s.file === file);
            if (entry) {
                entry.insertions = parseInt(ins, 10) || 0;
                entry.deletions = parseInt(del, 10) || 0;
            }
        }
    }

    const numStatUnstaged = execSafe('git', ['diff', '--numstat']);
    if (numStatUnstaged) {
        const lines = numStatUnstaged.split('\n');
        for (const line of lines) {
            if (!line) continue;
            const [ins, del, file] = line.split('\t');
            const entry = unstaged.find(s => s.file === file);
            if (entry) {
                entry.insertions = parseInt(ins, 10) || 0;
                entry.deletions = parseInt(del, 10) || 0;
            }
        }
    }

    const result: any = {
        branch,
        ahead,
        behind,
        staged,
        unstaged,
        untracked
    };

    // If --full is requested, pull the actual diff content
    if (fullDiff) {
        const diffArgs = targetFile ? ['diff', targetFile] : ['diff'];
        const diffStagedArgs = targetFile ? ['diff', '--cached', targetFile] : ['diff', '--cached'];

        const fullDiffOut = execSafe('git', diffArgs);
        const fullDiffStagedOut = execSafe('git', diffStagedArgs);

        // We attach the raw unified diff string rather than parsing hunks to save overhead
        // LLMs are perfectly capable of reading raw unified diffs, making custom hunk parsing redundant for v1
        if (fullDiffStagedOut) result.stagedDiff = fullDiffStagedOut;
        if (fullDiffOut) result.unstagedDiff = fullDiffOut;
    }

    return result;
}
