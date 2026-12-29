import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/** A code such as "kfe-qmzu-hda". There are 26^10 of them, so guessing one is not practical. */
export function newCode(): string {
  const pick = (count: number) => Array.from({ length: count }, () => LETTERS[randomInt(26)]).join('');
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}

export const newKey = () => randomBytes(24).toString('base64url');

export const hash = (text: string) => createHash('sha256').update(text).digest('hex');

export function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A session is "code.identity.signature". Only this server can make a valid signature. */
export function signSession(code: string, identity: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(`session:${code}.${identity}`).digest('base64url');
  return `${code}.${identity}.${signature}`;
}

/** Returns the identity inside a session, or undefined if it is fake or for another meeting. */
export function readSession(session: string, code: string, secret: string): string | undefined {
  const [sessionCode, identity] = session.split('.');
  if (sessionCode !== code || !identity) return undefined;
  return same(session, signSession(code, identity, secret)) ? identity : undefined;
}
