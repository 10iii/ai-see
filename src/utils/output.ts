/**
 * Core output management for ai-xray.
 * Guarantees Machine-First protocol: Pure JSON on stdout, structured error on stderr.
 */

// A very rough token estimator (approximately 4 characters per token for English/code)
export function estimateTokens(text: string): number {
    return Math.max(1, Math.ceil(text.length / 4));
}

// Ensure the final object doesn't exceed the token budget if one is provided
export function applyBudget(data: any, budget?: number): any {
    if (!budget || budget <= 0) return data;

    const serialized = JSON.stringify(data);
    const estimated = estimateTokens(serialized);

    if (estimated > budget) {
        // Actually truncate: serialize to JSON, cut to budget char limit, close cleanly
        const budgetChars = budget * 4;

        if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
            // Try pruning array values first (largest arrays get trimmed)
            const pruned = { ...data };
            const keys = Object.keys(pruned);

            // Sort keys by serialized size descending to prune largest first
            const keySizes = keys
                .filter(k => k !== '_meta')
                .map(k => ({ key: k, size: JSON.stringify(pruned[k]).length }))
                .sort((a, b) => b.size - a.size);

            for (const { key } of keySizes) {
                const currentSize = JSON.stringify(pruned).length;
                if (currentSize <= budgetChars) break;

                if (Array.isArray(pruned[key]) && pruned[key].length > 0) {
                    // Trim array items from the end until under budget
                    const arr = [...pruned[key]];
                    while (arr.length > 0 && JSON.stringify({ ...pruned, [key]: arr }).length > budgetChars) {
                        arr.pop();
                    }
                    pruned[key] = arr.length > 0 ? arr : `[TRUNCATED: ${pruned[key].length} items removed]`;
                } else if (typeof pruned[key] === 'string' && pruned[key].length > 200) {
                    // Truncate long string values
                    const allowedLen = Math.max(100, pruned[key].length - (currentSize - budgetChars));
                    pruned[key] = pruned[key].slice(0, allowedLen) + '...[TRUNCATED]';
                }
            }

            // Final fallback: if still over budget, hard-truncate the JSON string
            const prunedJson = JSON.stringify(pruned);
            if (prunedJson.length > budgetChars) {
                const truncatedStr = prunedJson.slice(0, budgetChars);
                // Try to parse back; if not valid, wrap as raw truncated output
                return {
                    _truncated_raw: truncatedStr,
                    _meta: {
                        tokensEstimate: estimated,
                        budget,
                        truncated: true,
                        hint: `Output exceeded budget of ${budget} tokens. Data was hard-truncated.`
                    }
                };
            }

            return {
                ...pruned,
                _meta: {
                    ...(pruned._meta || {}),
                    tokensEstimate: estimateTokens(JSON.stringify(pruned)),
                    budget,
                    truncated: true,
                    hint: `Output exceeded budget of ${budget} tokens. Some fields were pruned.`
                }
            };
        }

        // Non-object data: hard truncate the serialized string
        const truncated = serialized.slice(0, budgetChars);
        return {
            _truncated_raw: truncated,
            _meta: {
                tokensEstimate: estimated,
                budget,
                truncated: true,
                hint: `Output exceeded budget of ${budget} tokens. Data was hard-truncated.`
            }
        };
    }

    // Under budget — attach meta info
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
        return {
            ...data,
            _meta: {
                ...(data._meta || {}),
                tokensEstimate: estimated,
                budget,
                truncated: false
            }
        };
    }

    return data;
}

export function outputSuccess(data: any, budget?: number) {
    const finalData = applyBudget(data, budget);
    const output = JSON.stringify(finalData, null, process.argv.includes('--pretty') ? 2 : undefined) + '\n';
    process.stdout.write(output, () => process.exit(0));
}

export function outputError(error: unknown, code = 1) {
    const message = error instanceof Error ? error.message : String(error);
    const errorObj = {
        error: message,
        code: code
    };

    process.stderr.write(JSON.stringify(errorObj, null, process.argv.includes('--pretty') ? 2 : undefined) + '\n');
    process.exit(code);
}
