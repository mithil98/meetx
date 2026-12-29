// Puts the background blur files in client/public/vision, so the browser loads them from our own server.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const target = resolve(import.meta.dirname, '../client/public/vision');
const model = join(target, 'selfie_segmenter.tflite');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const MODEL_HASH = '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b';

if (!existsSync(model)) {
  mkdirSync(target, { recursive: true });
  // Use the MediaPipe version that LiveKit's own package depends on.
  const processors = createRequire(import.meta.url).resolve('@livekit/track-processors');
  const vision = createRequire(processors).resolve('@mediapipe/tasks-vision');
  cpSync(join(dirname(vision), 'wasm'), target, { recursive: true });

  const answer = await fetch(MODEL_URL);
  if (!answer.ok) throw new Error(`Could not download the background model: ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  const found = createHash('sha256').update(bytes).digest('hex');
  if (found !== MODEL_HASH) throw new Error('The background model is damaged: checksum does not match.');
  writeFileSync(model, bytes);
}
