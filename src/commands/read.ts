import { readFileSync, existsSync, statSync } from 'fs';
import { estimateTokens } from '../utils/output';

export function handleReadCommand(args: string[], budget?: number): any {
    let linesRange: [number, number] | null = null;
    let keysExtract: string[] | null = null;
    const files: string[] = [];

    for (const arg of args) {
        if (arg.startsWith('--lines=')) {
            const parts = arg.split('=')[1].split('-');
            if (parts.length === 2) {
                linesRange = [parseInt(parts[0], 10), parseInt(parts[1], 10)];
            }
        } else if (arg.startsWith('--keys=')) {
            keysExtract = arg.split('=')[1].split(',').map(k => k.trim());
        } else if (!arg.startsWith('--')) {
            files.push(arg);
        }
    }

    if (files.length === 0) {
        throw new Error('No files provided to read.');
    }

    const results = [];
    let currentEstimatedTokens = 0;

    for (const file of files) {
        if (!existsSync(file)) {
            results.push({ file, error: 'File not found' });
            continue;
        }
        const stat = statSync(file);
        if (stat.isDirectory()) {
            results.push({ file, error: 'Target is a directory, not a file' });
            continue;
        }

        try {
            const rawContent = readFileSync(file, 'utf-8');
            const linesCount = rawContent.split('\n').length;
            let finalContent: any = rawContent;
            let isTruncated = false;
            let contextMeta: any = undefined;

            // JSON Keys Extraction Mode
            if (keysExtract && file.endsWith('.json')) {
                try {
                    const parsed = JSON.parse(rawContent);
                    const extracted: Record<string, any> = {};
                    for (const k of keysExtract) {
                        if (k in parsed) extracted[k] = parsed[k];
                    }
                    finalContent = extracted;
                } catch {
                    // Fallback to text if parsing fails
                }
            }
            // Line Range Mode
            else if (linesRange && typeof finalContent === 'string') {
                const [start, end] = linesRange;
                const lines = rawContent.split('\n');
                // 1-indexed for users
                const slice = lines.slice(Math.max(0, start - 1), end);
                finalContent = slice.join('\n');
                contextMeta = { range: [start, Math.min(end, lines.length)] };
            }

            // Check purely text tokens against remaining budget
            if (budget && typeof finalContent === 'string') {
                const fileTokens = estimateTokens(finalContent);
                if (currentEstimatedTokens + fileTokens > budget) {
                    // How much budget do we have left for this file?
                    const remainingTokens = Math.max(0, budget - currentEstimatedTokens);
                    // Roughly 4 chars per token
                    const charLimit = remainingTokens * 4;

                    if (charLimit < 50) {
                        // Not enough room even for a snippet
                        results.push({ file, lines: linesCount, error: 'Skipped due to token budget limits' });
                        break; // Stop processing further files
                    } else {
                        finalContent = finalContent.slice(0, charLimit) + '\n...[TRUNCATED BY BUDGET]';
                        isTruncated = true;
                    }
                }
                currentEstimatedTokens += estimateTokens(finalContent);
            }

            const fileObj: any = {
                file,
                lines: linesCount,
                content: finalContent
            };

            if (contextMeta) fileObj.context = contextMeta;
            if (isTruncated) fileObj.truncated = true;

            results.push(fileObj);

        } catch (e: any) {
            results.push({ file, error: e.message || 'Failed to read file' });
        }
    }

    // If only one file requested, return just that object to save tokens
    if (files.length === 1 && results.length === 1) {
        return results[0];
    }

    return { files: results };
}
