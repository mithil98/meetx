// Finds the hands, body and face in camera pictures, and recognises signs. It runs beside the page, so the call stays smooth.
// Pictures come from this browser's own camera. They are thrown away at once and never leave this computer.
import { HolisticLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { decide, type Look } from './classify';
import typicalUrl from './model/centroids.bin?url';
import modelUrl from './model/isl_transformer.onnx?url';
import { FEATURES, FRAMES, lastFrames, type Seen, signFeatures, toFrame, WINDOW } from './points';

export type Picture = { picture: ImageBitmap; at: number };
export type Points = { leftHand?: NormalizedLandmark[]; rightHand?: NormalizedLandmark[]; pose?: NormalizedLandmark[] };
export type WorkerNews =
  | { type: 'ready' }
  | { type: 'problem' }
  /** "look" is only there when the model looked again, about six times per second. */
  | { type: 'seen'; at: number; points: Points; look?: Look };

const FILES = '/vision/signs';
/** How often the sign model looks again. */
const LOOK_EVERY = 160;

const tell = (news: WorkerNews) => postMessage(news);

async function openLandmarker() {
  const { default: factory } = await import(/* @vite-ignore */ new URL(`${FILES}/vision_wasm_internal.mjs`, location.origin).href);
  Object.assign(self, { ModuleFactory: factory }); // MediaPipe looks for its program here.
  return HolisticLandmarker.createFromOptions(
    { wasmLoaderPath: '', wasmBinaryPath: `${FILES}/vision_wasm_internal.wasm` },
    {
      // The processor is as fast as a small graphics card here, starts 20 times faster, and leaves the graphics card to the call.
      baseOptions: { modelAssetPath: `${FILES}/holistic_landmarker.task`, delegate: 'CPU' },
      runningMode: 'VIDEO',
    },
  );
}

async function openModel() {
  env.wasm.wasmPaths = { wasm: runtimeUrl };
  env.wasm.numThreads = 1;
  const [model, typical] = await Promise.all([
    InferenceSession.create(modelUrl, { executionProviders: ['wasm'] }),
    fetch(typicalUrl).then(async (answer) => new Float32Array(await answer.arrayBuffer())),
  ]);
  return async ({ x, mask }: { x: Float32Array; mask: Float32Array }) => {
    const answer = await model.run({
      x: new Tensor('float32', x, [1, FRAMES, FEATURES]),
      mask: new Tensor('float32', mask, [1, FRAMES]),
    });
    return decide(answer.logits!.data as Float32Array, answer.embedding!.data as Float32Array, typical);
  };
}

const ready = Promise.all([openLandmarker(), openModel()]);
ready.then(
  () => tell({ type: 'ready' }),
  (error) => {
    console.error(error);
    tell({ type: 'problem' });
  },
);

let seen: Seen[] = [];
let lookedAt = 0;

// The page sends the next picture only after it got the answer for this one, so pictures never pile up.
addEventListener('message', async ({ data: { picture, at } }: MessageEvent<Picture>) => {
  try {
    const [landmarker, classify] = await ready;
    const found = landmarker.detectForVideo(picture, at);
    const aspect = picture.width / picture.height;
    picture.close();
    const [leftHand, rightHand, pose, face] = [found.leftHandLandmarks[0], found.rightHandLandmarks[0], found.poseLandmarks[0], found.faceLandmarks[0]];
    seen = [...seen.filter((one) => one.at > at - WINDOW - 500), { at, frame: toFrame({ leftHand, rightHand, pose, face }) }];

    let look: Look | undefined;
    if (at - lookedAt >= LOOK_EVERY) {
      lookedAt = at;
      const features = at - seen[0]!.at >= WINDOW * 0.9 ? signFeatures(lastFrames(seen, at), aspect) : undefined;
      look = features ? await classify(features) : { kind: 'rest' };
    }
    tell({ type: 'seen', at, points: { leftHand, rightHand, pose }, look });
  } catch (error) {
    console.error(error);
    tell({ type: 'problem' });
  }
});
