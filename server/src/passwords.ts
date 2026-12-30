import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { notValid, Refused } from './errors.ts';

/**
 * The official advice (NIST) is 15 when a password is the only check. 10 is easier to live with, and we make
 * guessing slow in two more ways: a slow hash, and few tries.
 */
const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;
const COMMON = ['1234567890', '0123456789', '0987654321', 'qwertyuiop', 'password12', 'password123', 'password1234'];

const lengthOf = (text: string) => [...text].length;

export function checkNewPassword(password: string, email: string): void {
  if (lengthOf(password) < MIN_PASSWORD) throw new Refused(400, 'Use a password with at least 10 characters.');
  if (lengthOf(password) > MAX_PASSWORD) throw notValid();
  const easy = password.toLowerCase();
  if (new Set(easy).size < 5 || easy === email || COMMON.includes(easy)) {
    throw new Refused(400, 'This password is easy to guess. Choose another one.');
  }
}

/**
 * Hashing is slow on purpose and needs 19 MB each time. Node.js has four helpers for slow work. Two of them hash, so
 * the other two can still read files.
 */
const AT_ONCE = 2;
/** A queue without an end could be used to keep everybody out. */
const MAX_IN_QUEUE = 100;
let working = 0;
const queue: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (queue.length >= MAX_IN_QUEUE) throw new Refused(503, 'MeetX is very busy. Try again in a minute.');
  if (working < AT_ONCE) working++;
  else await new Promise<void>((myTurn) => queue.push(myTurn));
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next(); // The next one takes over our place.
    else working--;
  }
}

const argon2id = promisify(argon2);
type Strength = { memory: number; passes: number; parallelism: number };
const STRENGTH: Strength = { memory: 19_456, passes: 2, parallelism: 1 };

const slowHash = (password: string, salt: Buffer, strength: Strength, length: number): Promise<Buffer> =>
  inTurn(() => argon2id('argon2id', { message: password, nonce: salt, tagLength: length, ...strength }));

/** Base64 without the "=" at the end. */
const encode = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

/** The usual way to write down an Argon2 hash. It holds the salt and the strength, so we can check it later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const bytes = await slowHash(password, salt, STRENGTH, 32);
  const { memory, passes, parallelism } = STRENGTH;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${encode(salt)}$${encode(bytes)}`;
}

const HASH = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/;
const nobody = hashPassword('nobody');

/** Checks a password. Without a known hash it does the same work, so the answer takes equally long. */
export async function isPassword(known: string | null | undefined, password: string): Promise<boolean> {
  if (lengthOf(password) > MAX_PASSWORD) throw notValid();
  const [, memory, passes, parallelism, salt, expected] = HASH.exec(known ?? (await nobody)) ?? [];
  if (!salt || !expected) throw new Error('A password hash in the database is damaged.');
  const strength = { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) };
  const wanted = Buffer.from(expected, 'base64');
  const bytes = await slowHash(password, Buffer.from(salt, 'base64'), strength, wanted.length);
  return timingSafeEqual(bytes, wanted) && Boolean(known);
}
