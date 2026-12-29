// Decides what the sign model saw. Below the limit, the answer is "unsure" and never a word.

/**
 * What one look at the last 2.56 seconds gives.
 * sign: "score" says how much the movement looks like a known sign, up to 1.
 * unsure: a movement that is no known sign.  nothing: hands on their way up or down.  rest: no hand was up the whole time.
 */
export type Look = { kind: 'sign'; sign: number; score: number } | { kind: 'unsure' | 'nothing' | 'rest' };

/** The model has one extra answer after its 262 signs: "this is not a sign", for example while the hands go up or down. */
export const SIGNS = 262;
/**
 * Both limits must be reached. They were chosen on 124 dictionary videos of other signers, and checked on 124 more:
 * two of three words shown were right. The limit of the model's author (0.418 alone) gave more words, but most were wrong.
 */
export const MIN_SCORE = 0.6;
export const MIN_CHANCE = 0.8;

/**
 * answers: one number per sign, the highest is the best guess.
 * movement: the model's short description of this movement.
 * typical: the average description of each sign, one after another.
 */
export function decide(answers: Float32Array, movement: Float32Array, typical: Float32Array): Look {
  const highest = Math.max(...answers);
  const best = answers.indexOf(highest);
  if (best === SIGNS) return { kind: 'nothing' };
  // First check: how sure the model is, compared with all its other answers.
  const chance = 1 / answers.reduce((sum, value) => sum + Math.exp(value - highest), 0);
  // Second check: the movement must be close to a known sign, and that must be the same sign.
  let score = -1;
  let closest = -1;
  for (let sign = 0; sign < SIGNS; sign++) {
    const start = sign * movement.length;
    const close = movement.reduce((sum, value, i) => sum + value * typical[start + i]!, 0);
    if (close > score) [score, closest] = [close, sign];
  }
  const sure = closest === best && score >= MIN_SCORE && chance >= MIN_CHANCE;
  return sure ? { kind: 'sign', sign: best, score } : { kind: 'unsure' };
}
