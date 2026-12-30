// Puts the files for background blur and sign language in client/public/vision, so the browser loads them from our own server.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const target = resolve(import.meta.dirname, '../client/public/vision');
const signs = join(target, 'signs');
const MODELS = 'https://storage.googleapis.com/mediapipe-models';
const here = createRequire(import.meta.url);
/** Each package brings its own version of MediaPipe, and the files must match that version. */
const wasmOf = (require) => join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');

/** Downloads a model once, and checks that it is exactly the expected file. */
async function download(file, address, hash) {
  if (existsSync(file)) return;
  const answer = await fetch(`${MODELS}/${address}`);
  if (!answer.ok) throw new Error(`Could not download ${address}: ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  const found = createHash('sha256').update(bytes).digest('hex');
  if (found !== hash) throw new Error(`${address} is damaged: checksum does not match.`);
  writeFileSync(file, bytes);
}

mkdirSync(signs, { recursive: true });

// The programs are copied every time, so they always fit the installed version. That takes a moment. Only models are downloaded.
const blur = join(target, 'selfie_segmenter.tflite');
cpSync(wasmOf(createRequire(here.resolve('@livekit/track-processors'))), target, { recursive: true });
await download(
  blur,
  'image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
  '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
);

const holistic = join(signs, 'holistic_landmarker.task');
const wasm = join(wasmOf(here), 'vision_wasm_internal');
cpSync(`${wasm}.wasm`, join(signs, 'vision_wasm_internal.wasm'));
// Sign language runs in a worker, and a worker can only load this file as a module.
// Modules are stricter than scripts, so the function that prints its messages must exist before.
const program = readFileSync(`${wasm}.js`, 'utf8');
const module = `const custom_dbg = (...text) => console.debug(...text);\n${program}\nexport default ModuleFactory;\n`;
writeFileSync(join(signs, 'vision_wasm_internal.mjs'), module);
await download(
  holistic,
  'holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task',
  'e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8',
);
