import { describe, expect, it } from 'vitest';
import type { Look } from './classify';
import { emptySentence, nextSentence, type Sentence, toText } from './sentence';
import names from './model/signs.json';

const number = (name: string) => names.findIndex(([other]) => other === name);
const sign = (name: string, score = 0.8): Look => ({ kind: 'sign', sign: number(name), score });
const nothing: Look = { kind: 'nothing' };
const rest: Look = { kind: 'rest' };
const unsure: Look = { kind: 'unsure' };

/** Plays looks that are 160 ms apart. "hands" says whether a hand is visible. */
function play(looks: Look[], { from = emptySentence, hands = true } = {}): Sentence {
  return looks.reduce((sentence, look) => nextSentence(sentence, { at: sentence.at + 160, hands, look }), from);
}
const times = (count: number, look: Look) => Array.from({ length: count }, () => look);
const words = (sentence: Sentence) => sentence.signs.map((one) => names[one]![0]);

describe('building a sentence', () => {
  it('adds a sign only after the same answer four times in a row', () => {
    expect(words(play(times(3, sign('Hello'))))).toEqual([]);
    expect(words(play([...times(3, sign('Hello')), nothing, sign('Hello')]))).toEqual([]);
    expect(words(play(times(4, sign('Hello'))))).toEqual(['Hello']);
  });

  it('does not repeat a sign that is held', () => {
    expect(words(play(times(20, sign('Hello'))))).toEqual(['Hello']);
  });

  it('adds the same sign again after a pause', () => {
    const once = play(times(5, sign('Good')));
    expect(words(play(times(4, sign('Good')), { from: play(times(10, nothing), { from: once }) }))).toEqual(['Good', 'Good']);
  });

  it('never adds a word that the model is unsure about', () => {
    const sentence = play(times(10, unsure));
    expect(sentence.signs).toEqual([]);
    expect(sentence.status).toBe('unsure');
  });

  it('ignores signs while no hand is visible', () => {
    const sentence = play(times(10, sign('Hello')), { hands: false });
    expect(sentence.signs).toEqual([]);
    expect(sentence.status).toBe('noHands');
  });

  it('ends the sentence when the hands rest, and starts the next one after that', () => {
    const first = play(times(4, sign('Hello')));
    expect(play(times(20, nothing), { from: first }).done).toBe(false); // Still moving, or thinking about the next sign.
    const ended = play([rest], { from: first });
    expect(ended).toMatchObject({ number: 1, done: true });
    const next = play(times(4, sign('I')), { from: ended });
    expect(next).toMatchObject({ number: 2, done: false });
    expect(words(next)).toEqual(['I']);
  });
});

describe('text', () => {
  const text = (done: boolean, ...signs: string[]) => toText(signs.map(number), done);

  it('reads like a sentence', () => {
    expect(text(true, 'Hello', 'How are you')).toBe('Hello, how are you?');
    expect(text(true, 'Good morning', 'I', 'Teacher')).toBe('Good morning, I teacher.');
    expect(text(false, 'Tomorrow', 'Monday')).toBe('Tomorrow Monday');
    expect(text(true)).toBe('');
  });
});
