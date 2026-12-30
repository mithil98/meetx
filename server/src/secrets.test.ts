import { expect, test } from 'vitest';
import { cleanName, cleanText, cleanTitle } from './checks.ts';
import { hashPassword, isPassword } from './passwords.ts';
import { hash, newCode, readPass, same, writePass } from './secrets.ts';

test('codes look like abc-defg-hij', () => {
  for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
});

test('a pass cannot be changed or made by somebody else', () => {
  const pass = { code: 'abc-defg-hij', identity: 'person-1', call: 2, endsAt: 5 };
  const written = writePass(pass, 'secret');
  expect(readPass(written, 'secret')).toEqual(pass);
  expect(readPass(written, 'other')).toBeUndefined();
  const changed = Buffer.from(JSON.stringify({ ...pass, identity: 'person-2' })).toString('base64url');
  expect(readPass(`${changed}.${written.split('.')[1]}`, 'secret')).toBeUndefined();
  for (const nonsense of ['', '.', 'abc', 'a.b.c']) expect(readPass(nonsense, 'secret')).toBeUndefined();
});

test('same compares whole strings', () => {
  expect([same('abc', 'abc'), same('abc', 'abd'), same('abc', 'abcd')]).toEqual([true, false, false]);
});

test('host keys in browsers and passwords from the Rust server still work', async () => {
  expect(hash('host-key')).toBe('09f10e4bdc37a471382a5aa37101705b258c9b246fbcfa1e8727723214f1a738');
  const fromRust =
    '$argon2id$v=19$m=19456,t=2,p=1$VgZQwjGbfe1nTHB5NRPTzQ$Vvlx4u4H6KUGauZptrw/0kDemBLK3zeCzOgYDvrVThc';
  expect(await isPassword(fromRust, 'blue kettle 42')).toBe(true);
  expect(await isPassword(fromRust, 'blue kettle 43')).toBe(false);
});

test('passwords', async () => {
  const known = await hashPassword('blue kettle 42');
  expect(known).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
  expect(known).not.toBe(await hashPassword('blue kettle 42'));
  expect(await isPassword(known, 'blue kettle 42')).toBe(true);
  // Without an account, nothing is right.
  expect(await isPassword(undefined, 'nobody')).toBe(false);
});

test('a flood of passwords is refused instead of making everybody wait', async () => {
  const flood = await Promise.allSettled(Array.from({ length: 150 }, () => hashPassword('blue kettle 42')));
  expect(flood.filter((one) => one.status === 'rejected')).toHaveLength(48); // 2 at work and 100 in the queue.
  await hashPassword('blue kettle 42'); // Afterwards all is as usual.
}, 20_000);

test('names keep letters of all languages and lose what nobody can see', () => {
  for (const name of ['Priya Nair', 'അരുണ്\u200D', 'नेहा', 'Zoë', '李', '👩\u200D🚀 Sara']) expect(cleanText(name)).toBe(name);
  expect(cleanText(' a\u0000\tb\u202E ')).toBe('a b');
  expect(cleanTitle('\u200B')).toBe('');
  expect(() => cleanName('\u200B')).toThrow('Enter your name.');
});
