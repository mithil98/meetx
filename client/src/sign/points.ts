// Turns the body points of a short moment into the numbers that the sign model expects.
// Same steps as the Python code that trained the model: https://github.com/aJoshiG/isl-recognition (MIT licence).
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

/** One camera frame: x and y of 102 points. NaN means that the point was not seen. */
export type Frame = Float32Array;
export type Seen = { at: number; frame: Frame };
export type Body = Record<'leftHand' | 'rightHand' | 'pose' | 'face', NormalizedLandmark[] | undefined>;

/** The model learned from 64 frames at 25 frames per second, so it always looks at the last 2.56 seconds. */
export const FRAMES = 64;
export const FPS = 25;
export const WINDOW = (FRAMES / FPS) * 1000;

// The order matters: 21 points of each hand, then 9 of the body, then 51 of the face (lips, nose, eyes, eyebrows).
const POSE = [0, 11, 12, 13, 14, 15, 16, 23, 24];
// prettier-ignore
const FACE = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375,
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308,
  1, 33, 133, 362, 263, 70, 105, 107, 300, 334, 336,
];
const HAND = 21;
const HANDS = [0, HAND];
const POINTS = 2 * HAND + POSE.length + FACE.length;
const [LEFT_SHOULDER, RIGHT_SHOULDER, LEFT_WRIST, RIGHT_WRIST] = [43, 44, 47, 48];

const VALUES = POINTS * 2;
/** Position and speed of every point, the shape of both hands, and which hands are visible. */
export const FEATURES = VALUES * 2 + 2 * HAND * 2 + 2;
/** A hand counts as raised above this height: 1.35 shoulder widths below the shoulders. */
const REST_HEIGHT = 1.35;
/** Frames to keep before and after the sign. */
const MARGIN = 2;
const MAX_VALUE = 10;
/** A longer gap between two camera frames is not filled in. */
const MAX_GAP = 250;

export function toFrame({ leftHand, rightHand, pose, face }: Body): Frame {
  const frame = new Float32Array(VALUES).fill(NaN);
  const put = (index: number, point?: NormalizedLandmark) => point && frame.set([point.x, point.y], index * 2);
  for (let i = 0; i < HAND; i++) {
    put(i, leftHand?.[i]);
    put(HAND + i, rightHand?.[i]);
  }
  POSE.forEach((point, i) => put(2 * HAND + i, pose?.[point]));
  FACE.forEach((point, i) => put(2 * HAND + POSE.length + i, face?.[point]));
  return frame;
}

/** Cameras give 10 to 60 frames per second. This makes exactly 64 frames that are 40 ms apart, ending at "end". */
export function lastFrames(seen: Seen[], end: number): Frame[] {
  let index = 0;
  return Array.from({ length: FRAMES }, (_, i) => {
    const at = end - (FRAMES - 1 - i) * (1000 / FPS);
    while (index + 1 < seen.length && seen[index + 1]!.at <= at) index++;
    const before = seen[index]!;
    const after = seen[index + 1] ?? before;
    const gap = after.at - before.at;
    if (at < before.at || gap > MAX_GAP || (gap === 0 && at > before.at + MAX_GAP)) return new Float32Array(VALUES).fill(NaN);
    const part = gap ? (at - before.at) / gap : 0;
    return before.frame.map((value, k) => (part ? value * (1 - part) + after.frame[k]! * part : value));
  });
}

/** Undefined when the shoulders are not visible: then nobody can say where the hands are. */
export function signFeatures(frames: Frame[], aspect: number): { x: Float32Array; mask: Float32Array } | undefined {
  const sized = sameSize(frames, aspect);
  const sign = sized && onlySign(sized);
  return sign && toFeatures(sign);
}

/** Makes people near and far from the camera the same size, with the middle of the shoulders at 0. */
function sameSize(frames: Frame[], aspect: number): Frame[] | undefined {
  const wide = frames.map((frame) => frame.map((value, k) => (k % 2 ? value : value * aspect)));
  const shoulders = wide.map((f) => [f[LEFT_SHOULDER * 2]!, f[LEFT_SHOULDER * 2 + 1]!, f[RIGHT_SHOULDER * 2]!, f[RIGHT_SHOULDER * 2 + 1]!] as const);
  const middle = [median(shoulders.map(([lx, , rx]) => (lx + rx) / 2)), median(shoulders.map(([, ly, , ry]) => (ly + ry) / 2))];
  const width = median(shoulders.map(([lx, ly, rx, ry]) => Math.hypot(lx - rx, ly - ry)));
  if (!(width > 1e-6)) return undefined;
  return wide.map((frame) => frame.map((value, k) => (value - middle[k % 2]!) / width));
}

/** Cuts off the frames before the hands go up and after they come down. Undefined if no hand is raised. */
function onlySign(frames: Frame[]): Frame[] | undefined {
  const raised = (f: Frame) => {
    const shoulders = (f[LEFT_SHOULDER * 2 + 1]! + f[RIGHT_SHOULDER * 2 + 1]!) / 2;
    return [LEFT_WRIST, RIGHT_WRIST].some((wrist) => f[wrist * 2 + 1]! - shoulders <= REST_HEIGHT);
  };
  const first = frames.findIndex(raised);
  if (first < 0) return undefined;
  return frames.slice(Math.max(0, first - MARGIN), frames.findLastIndex(raised) + MARGIN + 1);
}

function toFeatures(frames: Frame[]) {
  const x = new Float32Array(FRAMES * FEATURES);
  const mask = new Float32Array(FRAMES).fill(1, 0, frames.length);
  const handSizes = HANDS.map((hand) => median(frames.map((f) => distance(f, hand, hand + 9)))); // From the wrist to the middle knuckle.

  frames.forEach((frame, t) => {
    const before = frames[t - 1];
    const speed = frame.map((value, k) => (before ? (value - before[k]!) * FPS : 0));
    const shapes = HANDS.flatMap((hand, side) =>
      Array.from({ length: HAND * 2 }, (_, k) => (frame[hand * 2 + k]! - frame[hand * 2 + (k % 2)]!) / handSizes[side]!),
    );
    const visible = HANDS.map((hand) => (Number.isNaN(frame[hand * 2]!) ? 0 : 1));
    const all = [...frame, ...speed, ...shapes, ...visible];
    x.set(all.map((value) => (Number.isFinite(value) ? Math.max(-MAX_VALUE, Math.min(MAX_VALUE, value)) : 0)), t * FEATURES);
  });
  return { x, mask };
}

const distance = (f: Frame, a: number, b: number) => Math.hypot(f[a * 2]! - f[b * 2]!, f[a * 2 + 1]! - f[b * 2 + 1]!);

/** The middle value, without the points that were not seen. */
function median(values: number[]): number {
  const sorted = values.filter((value) => !Number.isNaN(value)).sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}
