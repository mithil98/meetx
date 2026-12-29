import { expect, it } from 'vitest';
import { decide, SIGNS } from './classify';

// Small stand-ins for the model's numbers: each sign's typical movement points in one of three directions.
const typical = new Float32Array(SIGNS * 3);
for (let sign = 0; sign < SIGNS; sign++) typical[sign * 3 + (sign < 2 ? sign : 2)] = 1;
const answers = (best: number, value = 20) => Float32Array.from({ length: SIGNS + 1 }, (_, i) => (i === best ? value : 0));
const movement = (...numbers: number[]) => Float32Array.from(numbers);

it('gives a sign only when the model is sure and the movement is close to the same sign', () => {
  expect(decide(answers(1), movement(0, 0.9, 0), typical)).toMatchObject({ kind: 'sign', sign: 1 });
  expect(decide(answers(1, 5), movement(0, 0.9, 0), typical).kind).toBe('unsure'); // Other signs are nearly as likely.
  expect(decide(answers(1), movement(0, 0.5, 0), typical).kind).toBe('unsure'); // Close to no sign.
  expect(decide(answers(1), movement(0.9, 0.1, 0), typical).kind).toBe('unsure'); // Close to a different sign.
  expect(decide(answers(SIGNS), movement(0, 0.9, 0), typical).kind).toBe('nothing');
});
