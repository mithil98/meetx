import { expect, test } from 'vitest';
import { newCode, readSession, same, signSession } from './secrets.ts';

test('codes look like abc-defg-hij', () => {
  for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
});

test('a session works only for its own meeting, person and secret', () => {
  const session = signSession('abc-defg-hij', 'person-1', 'secret');
  expect(readSession(session, 'abc-defg-hij', 'secret')).toBe('person-1');
  expect(readSession(session, 'xyz-defg-hij', 'secret')).toBeUndefined();
  expect(readSession(session, 'abc-defg-hij', 'other')).toBeUndefined();
  expect(readSession(session.replace('person-1', 'person-2'), 'abc-defg-hij', 'secret')).toBeUndefined();
  expect(readSession('', 'abc-defg-hij', 'secret')).toBeUndefined();
});

test('same compares whole strings', () => {
  expect(same('abc', 'abc')).toBe(true);
  expect(same('abc', 'abd')).toBe(false);
  expect(same('abc', 'abcd')).toBe(false);
});
