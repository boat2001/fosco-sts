/**
 * Vercel Serverless Function Entry
 *
 * This file is bundled by scripts/build-vercel-api.mjs into a single,
 * self-contained api/index.js. Bundling is required because Vercel only
 * packages the api/ directory into the serverless runtime — the src/
 * directory is NOT available at runtime (previously caused
 * ERR_MODULE_NOT_FOUND on every /api/* request).
 */
import { app } from '../src/server/app';

export default app;

