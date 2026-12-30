import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/** A code such as "kfe-qmzu-hda". There are 26^10 of them, so guessing one is not practical. */
export function newCode(): string {
  const pick = (count: number) => Array.from({ length: count }, () => LETTERS[randomInt(26)]).join('');
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}

export const newKey = () => randomBytes(24).toString('base64url');

export const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/** Always takes the same time, so nobody can guess a secret letter by letter from the speed of the answer. */
export function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A signature that only this server can make, because only this server knows the secret. */
export const sign = (text: string, secret: string) => createHmac('sha256', secret).update(text).digest('base64url');

/**
 * Lets a person come back into the call, and lets a host use the host buttons. The browser keeps it.
 * It works for one call only, and for one day at most.
 */
export type Pass = {
  code: string;
  identity: string;
  /** Which call of the meeting. See "call" in store.ts. */
  call: number;
  endsAt: number;
  /** This pass belongs to the owner. Then it only works in a browser where the owner is signed in. */
  owner?: boolean;
};

/** Everybody can read a pass, but a changed one no longer fits its signature. */
export function writePass(pass: Pass, secret: string): string {
  const text = Buffer.from(JSON.stringify(pass)).toString('base64url');
  return `${text}.${sign(`pass:${text}`, secret)}`;
}

/** Returns undefined if the pass is not from this server. */
export function readPass(written: string, secret: string): Pass | undefined {
  const [text = '', signature = ''] = written.split('.');
  if (!same(signature, sign(`pass:${text}`, secret))) return undefined;
  return JSON.parse(Buffer.from(text, 'base64url').toString());
}
