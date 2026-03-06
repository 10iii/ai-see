import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { execFileSync } from 'child_process';

/**
 * Executes a child process purely for simple string returns
 * Used for fast probes like git status
 */
const EXEC_TIMEOUT = 10000;

function execSafe(command: string, args: string[]): string | null {
    try {
        return execFileSync(command, args, { stdio: 'pipe', encoding: 'utf-8', timeout: EXEC_TIMEOUT }).trim();
    } catch {
        return null;
    }
}

export function handleEnvCommand(): any {
    const cwd = process.cwd();
    const pkgPath = join(cwd, 'package.json');

    if (!existsSync(pkgPath)) {
        return {
            packageManager: null,
            node: { version: process.version, engines: undefined },
            frameworks: [],
            scripts: {},
            _note: 'Not a Node.js project: package.json not found.'
        };
    }

    let pkg: any;
    try {
        pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    } catch (e) {
        throw new Error('Failed to parse package.json.');
    }

    // 1. Package Manager Detection
    let pmInfo = { name: 'npm', version: 'unknown' };
    if (existsSync(join(cwd, 'pnpm-lock.yaml'))) {
        pmInfo.name = 'pnpm';
        const ver = execSafe('pnpm', ['--version']);
        if (ver) pmInfo.version = ver;
    } else if (existsSync(join(cwd, 'yarn.lock'))) {
        pmInfo.name = 'yarn';
        const ver = execSafe('yarn', ['--version']);
        if (ver) pmInfo.version = ver;
    } else if (existsSync(join(cwd, 'bun.lockb'))) {
        pmInfo.name = 'bun';
        const ver = execSafe('bun', ['--version']);
        if (ver) pmInfo.version = ver;
    } else {
        // default to npm
        const ver = execSafe('npm', ['--version']);
        if (ver) pmInfo.version = ver;
    }

    // 2. Node Version
    const nodeInfo = {
        version: process.version,
        engines: pkg.engines?.node
    };

    // 3. Frameworks
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    const allDeps = Object.keys(deps);
    const knownFrameworks = ['react', 'vue', 'next', 'nuxt', 'svelte', 'express', 'nestjs', 'tailwindcss', 'prisma', 'vite', 'webpack'];
    const detectedFrameworks = knownFrameworks.filter(f => allDeps.includes(f));

    // 4. Test Framework
    let testFramework = null;
    if (allDeps.includes('vitest')) {
        testFramework = {
            name: 'vitest',
            runCommand: `npx vitest run --reporter=json`,
            parseHint: `Look for 'testResults[].assertionResults[].failureMessages'`
        };
    } else if (allDeps.includes('jest')) {
        testFramework = {
            name: 'jest',
            runCommand: `npx jest --json`,
            parseHint: `Look for 'testResults[].assertionResults[].failureMessages'`
        };
    }

    // 5. Lint Framework
    let lintFramework = null;
    if (allDeps.includes('eslint')) {
        lintFramework = {
            name: 'eslint',
            runCommand: `npx eslint . --format=json`,
            parseHint: `Array of objects with 'filePath' and 'messages[]'`
        };
    }

    // 6. Git Status
    let git = null;
    if (existsSync(join(cwd, '.git'))) {
        const branch = execSafe('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
        const status = execSafe('git', ['status', '--porcelain']);
        const remote = execSafe('git', ['config', '--get', 'remote.origin.url']);
        git = {
            branch: branch || 'unknown',
            hasUncommitted: !!status,
            remoteUrl: remote || null
        };
    }

    const result: any = {
        packageManager: pmInfo,
        node: nodeInfo,
        frameworks: detectedFrameworks,
        scripts: pkg.scripts || {},
    };

    if (pkg.workspaces) {
        result.workspaces = pkg.workspaces;
    }

    if (testFramework) result.testFramework = testFramework;
    if (lintFramework) result.lintFramework = lintFramework;
    if (git) result.git = git;

    return result;
}
