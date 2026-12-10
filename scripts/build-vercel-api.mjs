/**
 * Builds the self-contained Vercel serverless function (api/index.js).
 *
 * esbuild bundles src/server/app.ts and all of its (relative) imports into a
 * single ESM file. npm packages (express, @supabase/supabase-js) and Node
 * built-ins are kept external and resolved from node_modules at runtime.
 *
 * Run:  node scripts/build-vercel-api.mjs
 */
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const outfile = 'api/index.js';

try {
  rmSync(outfile, { force: true });
  await build({
    entryPoints: ['scripts/vercel-entry.ts'],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    packages: 'external',
    sourcemap: true,
    outfile
  });
  console.log('✓ Built self-contained Vercel API function ->', outfile);
} catch (err) {
  console.error('✗ Failed to build Vercel API function:', err);
  process.exit(1);
}

