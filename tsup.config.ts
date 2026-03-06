import { defineConfig } from 'tsup';

export default defineConfig({
    entry: ['src/cli.ts'],
    format: ['cjs'],
    target: 'node18',
    clean: true,
    minify: true,
    // We bundle everything so there are zero dependencies at runtime
    noExternal: [/(.*)/],
});
