#!/usr/bin/env node

/**
 * Entry point for ai-xray.
 * Parses raw `process.argv` and routes to command modules.
 */

import { outputError, outputSuccess } from './utils/output';
import { handleEnvCommand } from './commands/env';
import { handleTreeCommand } from './commands/tree';
import { handleReadCommand } from './commands/read';
import { handleDiffCommand } from './commands/diff';
import { handleScoutCommand } from './commands/scout';
import { handleInitCommand } from './commands/init';

// Global error handler to guarantee valid JSON on crash
process.on('uncaughtException', (err) => {
    outputError(err, 1);
});
process.on('unhandledRejection', (err) => {
    outputError(err, 1);
});

async function main() {
    const args = process.argv.slice(2);

    if (args.length === 0 || args[0] === 'help' || args.includes('--help') || args.includes('-h')) {
        outputSuccess({
            _help: "ai-xray: Structured Context Gathering for AI Agents",
            commands: {
                "scout": {
                    usage: "ai-xray scout [--budget=N]",
                    desc: "One-shot comprehensive environment scan. Bundles env, tree, readmes, diffs."
                },
                "env": {
                    usage: "ai-xray env",
                    desc: "Detect package manager, node version, frameworks, test setups."
                },
                "tree": {
                    usage: "ai-xray tree [dir] [--depth=N] [--budget=N]",
                    desc: "Explore directory structure with smart json compaction."
                },
                "read": {
                    usage: "ai-xray read <file...> [--lines=N-M] [--keys=a,b] [--budget=N]",
                    desc: "Extract exact files, specific line ranges, or json keys."
                },
                "diff": {
                    usage: "ai-xray diff [--full] [--file=path]",
                    desc: "Get git status, changed lines count, or full patch hunks."
                },
                "init": {
                    usage: "ai-xray init [--format=cursorrules|claude|agents]",
                    desc: "Auto-inject ai-xray usage instructions into project agent rules."
                }
            },
            global_flags: {
                "--budget=N": "Truncates/summarizes output to fit within N approximate tokens.",
                "--pretty": "Human readable formatting (not recommended for AI LLMs natively)."
            }
        });
        return;
    }

    const command = args[0];
    const originalParams = args.slice(1);

    // Extract global flags
    let budget: number | undefined;
    const commandParams: string[] = [];

    for (const p of originalParams) {
        if (p.startsWith('--budget=')) {
            budget = parseInt(p.split('=')[1], 10);
            if (isNaN(budget)) {
                outputError('Invalid --budget value. Must be a number.', 1);
            }
        } else if (p === '--pretty') {
            // handled globally in output.ts by inspecting process.argv
        } else {
            commandParams.push(p);
        }
    }

    try {
        let result: any;
        switch (command) {
            case 'scout':
                result = handleScoutCommand(budget);
                break;
            case 'env':
                result = handleEnvCommand();
                break;
            case 'tree':
                result = handleTreeCommand(commandParams, budget);
                break;
            case 'read':
                result = handleReadCommand(commandParams, budget);
                break;
            case 'diff':
                result = handleDiffCommand(commandParams, budget);
                break;
            case 'init':
                result = handleInitCommand(commandParams);
                break;
            default:
                outputError(`Unknown command: ${command}`);
                return;
        }

        // Commands return plain objects, we funnel them through the budget system
        outputSuccess(result, budget);

    } catch (error) {
        outputError(error);
    }
}

main();
