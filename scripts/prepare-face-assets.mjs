

import { cpSync, mkdirSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const WASM_SRC = path.join(ROOT, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const WASM_DEST = path.join(ROOT, 'public', 'wasm');
const MODELS_DEST = path.join(ROOT, 'public', 'models');

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MODEL_FILE = path.join(MODELS_DEST, 'face_landmarker.task');

console.log('STS Face Landmarker Asset Preparation\n');


if (!existsSync(WASM_SRC)) {
  console.error(`✗ @mediapipe/tasks-vision WASM directory not found at ${WASM_SRC}`);
  console.error('  Run `npm install @mediapipe/tasks-vision` first.');
  process.exit(1);
}

mkdirSync(WASM_DEST, { recursive: true });
cpSync(WASM_SRC, WASM_DEST, { recursive: true, force: true });
console.log(`✓ Copied MediaPipe WASM runtime -> public/wasm/`);


const visionJs = path.join(WASM_SRC, 'vision_wasm_internal.js');
if (existsSync(visionJs)) {
  cpSync(visionJs, path.join(WASM_DEST, 'vision_wasm_internal.js'), { force: true });
  console.log(`✓ Copied vision_wasm_internal.js -> public/wasm/`);
}

mkdirSync(MODELS_DEST, { recursive: true });

if (existsSync(MODEL_FILE)) {
  console.log(`✓ face_landmarker.task already exists -> public/models/`);
} else {
  console.log(`Downloading face_landmarker.task (${MODEL_URL})...`);
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(MODEL_FILE, buf);
    console.log(`✓ Downloaded face_landmarker.task (${(buf.length / 1024).toFixed(0)} KB) -> public/models/`);
  } catch (err) {
    console.error(`✗ Failed to download face_landmarker.task: ${err.message}`);
    console.error('  The app will still work, but landmark-based gesture auto-detection will fall back to manual confirmation.');
  }
}

console.log('\n✓ Asset preparation complete.');

