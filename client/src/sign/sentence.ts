// Builds sentences from what the sign model sees. A word is added only when the model is sure several times in a row.
import type { Look } from './classify';
import names from './model/signs.json';

/** What the person sees about the recognition right now. */
export type Status = 'noHands' | 'watching' | 'unsure' | 'sign';
export type Sentence = {
  /** Goes up by one for every new sentence. */
  number: number;
  /** Numbers of the signs, in the order of signing. */
  signs: number[];
  done: boolean;
  status: Status;
  at: number;
  /** The newest answer, how often it came in a row, and when the last added sign was still seen. */
  same: { sign: number; count: number };
  signAt: number;
  handsAt: number;
};

const SURE_AFTER = 4;
/** The same sign counts again only after this pause (ms). */
const REPEAT_AFTER = 1500;
/** Ends a sentence also for people whose hands never rest. */
const END_AFTER = 8000;
/** MediaPipe sometimes loses a fast hand for a moment. */
const HANDS_GONE_AFTER = 600;
export const MAX_SIGNS = 20;

export const emptySentence: Sentence = {
  number: 1, signs: [], done: false, status: 'noHands', at: 0, same: { sign: -1, count: 0 }, signAt: 0, handsAt: -Infinity,
};

export function nextSentence(old: Sentence, { at, hands, look }: { at: number; hands: boolean; look: Look }): Sentence {
  const handsAt = hands ? at : old.handsAt;
  const visible = at - handsAt < HANDS_GONE_AFTER;
  const sign = visible && look.kind === 'sign' ? look.sign : -1;
  const same = { sign, count: sign >= 0 && sign === old.same.sign ? old.same.count + 1 : 1 };
  const next: Sentence = { ...old, at, handsAt, same, status: !visible ? 'noHands' : look.kind === 'unsure' ? 'unsure' : sign >= 0 ? 'sign' : 'watching' };

  if (sign >= 0 && same.count >= SURE_AFTER) {
    const held = old.signs.at(-1) === sign && at - old.signAt < REPEAT_AFTER;
    next.signAt = at;
    if (held) return next;
    const fresh = old.done || old.signs.length >= MAX_SIGNS;
    return { ...next, number: fresh ? old.number + 1 : old.number, signs: fresh ? [sign] : [...old.signs, sign], done: false };
  }
  // An answer that is not stable yet is not shown as a word.
  if (next.status === 'sign') next.status = 'watching';
  if (old.signs.length && (look.kind === 'rest' || at - old.signAt > END_AFTER)) next.done = true;
  return next;
}

const GREETINGS = ['Hello', 'Good morning', 'Good afternoon', 'Good evening', 'Good night', 'Thank you'];
const CAPITALS = ['I', 'India', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The words stay in the order of signing. Sign languages have their own grammar, and this does not translate it. */
export function toText(signs: number[], done: boolean): string {
  const words = signs.map((sign) => names[sign]![0]!);
  const text = words
    .map((word, i) => (i > 0 && !CAPITALS.includes(word) ? word.toLowerCase() : word) + (i < words.length - 1 && GREETINGS.includes(word) ? ',' : ''))
    .join(' ');
  return done && text ? text + (words.at(-1) === 'How are you' ? '?' : '.') : text;
}
