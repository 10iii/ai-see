import { readdirSync, statSync, existsSync, readFileSync } from 'fs';
import { join, basename } from 'path';

function buildIgnoreMatcher(cwd: string): (path: string) => boolean {
    const ignoreFile = join(cwd, '.gitignore');
    const defaults = ['node_modules', '.git', 'dist', '.next', 'build', 'out', 'coverage'];

    let patterns: string[] = [];
    if (existsSync(ignoreFile)) {
        const lines = readFileSync(ignoreFile, 'utf-8').split('\n');
        patterns = lines
            .map(l => l.trim())
            .filter(l => l && !l.startsWith('#'))
            .map(l => l.replace(/\/$/, '')); // normalize dir ignores
    }

    const allIgnores = new Set([...defaults, ...patterns]);

    return (path: string) => {
        const name = basename(path);
        // Rough match for v1.0, sufficient for 95% of use cases
        if (allIgnores.has(name)) return true;
        for (const pattern of allIgnores) {
            if (pattern.startsWith('*') && name.endsWith(pattern.slice(1))) return true;
        }
        return false;
    };
}

export function handleTreeCommand(args: string[], budget?: number): any {
    let targetDir = '.';
    let maxDepth = 3;

    for (const arg of args) {
        if (arg.startsWith('--depth=')) {
            maxDepth = parseInt(arg.split('=')[1], 10) || 3;
        } else if (!arg.startsWith('--')) {
            targetDir = arg;
        }
    }

    const fullTarget = join(process.cwd(), targetDir);
    if (!existsSync(fullTarget)) {
        throw new Error(`Directory not found: ${targetDir}`);
    }

    const isIgnored = buildIgnoreMatcher(process.cwd());
    const stats = {
        totalFiles: 0,
        displayed: 0,
        ignoredDirs: new Set<string>()
    };

    function traverse(currentPath: string, currentDepth: number): any {
        if (currentDepth > maxDepth) {
            return { _more: true }; // Hit depth limit
        }

        let entries: string[] = [];
        try {
            entries = readdirSync(currentPath);
        } catch {
            return {}; // Permission issues
        }

        const result: Record<string, any> = {};
        const filesOnly: string[] = [];
        let hiddenCount = 0;

        for (const entry of entries) {
            const entryPath = join(currentPath, entry);

            if (isIgnored(entryPath) || entry.startsWith('.DS_Store')) {
                const stat = statSync(entryPath, { throwIfNoEntry: false });
                if (stat?.isDirectory()) {
                    stats.ignoredDirs.add(entry);
                }
                continue;
            }

            const stat = statSync(entryPath, { throwIfNoEntry: false });
            if (!stat) continue;

            if (stat.isDirectory()) {
                const sub = traverse(entryPath, currentDepth + 1);
                if (sub && Object.keys(sub).length > 0) {
                    result[entry + '/'] = sub;
                } else if (sub && sub._more) {
                    result[entry + '/'] = { _more: true };
                }
            } else {
                stats.totalFiles++;

                // Basic budget pruning threshold logic: if we are displaying too many files, start summarizing 
                // to stay within reasonable bounds even before the global output filter kicks in.
                if (stats.displayed > 200) {
                    hiddenCount++;
                } else {
                    filesOnly.push(entry);
                    stats.displayed++;
                }
            }
        }

        if (filesOnly.length > 0) {
            if (Object.keys(result).length === 0) {
                // It's a directory with ONLY files. Use the flat array optimization.
                const res: any = { _files: filesOnly };
                if (hiddenCount > 0) res._more = hiddenCount;
                return res;
            } else {
                // Mixed dir
                for (const f of filesOnly) result[f] = {};
                if (hiddenCount > 0) result['_moreReplacedFiles'] = hiddenCount;
            }
        }

        return result;
    }

    const structure = traverse(fullTarget, 1);

    return {
        root: targetDir,
        depth: maxDepth,
        structure,
        stats: {
            totalFiles: stats.totalFiles,
            displayed: stats.displayed,
            ignored: Array.from(stats.ignoredDirs)
        }
    };
}
