import { expect, test } from 'vitest';
import { readMessage } from './messages';

const bytes = (data: unknown) => new TextEncoder().encode(typeof data === 'string' ? data : JSON.stringify(data));

test('good messages are read', () => {
  expect(readMessage('chat', bytes({ text: 'Hi' }))).toEqual({ text: 'Hi' });
  expect(readMessage('reaction', bytes({ emoji: '👍' }))).toEqual({ emoji: '👍' });
  expect(readMessage('caption', bytes({ text: 'so', done: true }))).toEqual({ text: 'so', done: true });
});

test('broken or unexpected messages are ignored', () => {
  for (const bad of ['not json', 'null', { text: 5 }, { text: '  ' }, { text: 'x'.repeat(2001) }]) {
    expect(readMessage('chat', bytes(bad))).toBeUndefined();
  }
  expect(readMessage('reaction', bytes({ emoji: 'anything' }))).toBeUndefined();
});
