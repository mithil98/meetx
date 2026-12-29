import { expect, test } from 'vitest';
import { maySign, readMessage } from './messages';

const bytes = (data: unknown) => new TextEncoder().encode(typeof data === 'string' ? data : JSON.stringify(data));

test('good messages are read', () => {
  expect(readMessage('chat', bytes({ text: 'Hi' }))).toEqual({ text: 'Hi' });
  expect(readMessage('reaction', bytes({ emoji: '👍' }))).toEqual({ emoji: '👍' });
  expect(readMessage('caption', bytes({ text: 'so', done: true }))).toEqual({ text: 'so', done: true });
  expect(readMessage('sign', bytes({ sentence: 7, signs: [101, 108], done: true, name: 'Host' }))).toEqual({ sentence: 7, signs: [101, 108], done: true });
});

test('broken or unexpected messages are ignored', () => {
  for (const bad of ['not json', 'null', { text: 5 }, { text: '  ' }, { text: 'x'.repeat(2001) }]) {
    expect(readMessage('chat', bytes(bad))).toBeUndefined();
  }
  expect(readMessage('reaction', bytes({ emoji: 'anything' }))).toBeUndefined();
  for (const signs of ['Hello', ['Hello'], [262], [-1], [1.5], [null], Array(21).fill(1)]) {
    expect(readMessage('sign', bytes({ sentence: 1, signs }))).toBeUndefined();
  }
});

test('only allowed people can share sign language captions', () => {
  const settings = { access: 'ask', allowMic: true, allowCamera: true, allowScreen: true, allowChat: true, allowReactions: true, allowSigns: true, showSigns: true } as const;
  const info = { title: '', hosts: ['host'], signsOff: ['blocked'], settings };
  expect(maySign(info, 'guest')).toBe(true);
  expect(maySign(info, 'blocked')).toBe(false);
  const hostsOnly = { ...info, settings: { ...settings, allowSigns: false } };
  expect([maySign(hostsOnly, 'guest'), maySign(hostsOnly, 'host')]).toEqual([false, true]);
  const hidden = { ...info, settings: { ...settings, showSigns: false } };
  expect(maySign(hidden, 'host')).toBe(false);
});
