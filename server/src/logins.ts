// Who is asking? The browser keeps a secret key in a cookie, and the database knows whose key it is.
import type { Request, Response } from 'express';
import { notSignedIn, Refused } from './errors.ts';
import { hash, newKey } from './secrets.ts';
import type { Server } from './server.ts';
import { type Account, KEEP_LOGINS } from './store.ts';

const LOGIN_COOKIE = 'meetx_login';

/** A value from the browser's cookies, or "". */
export function cookie(request: Request, name: string): string {
  const pairs = (request.headers.cookie ?? '').split(';').map((pair) => pair.trim());
  return pairs.find((pair) => pair.startsWith(`${name}=`))?.slice(name.length + 1) ?? '';
}

/** On the internet, a web server in front of MeetX does the HTTPS part and adds this header. */
export const isHttps = (request: Request) => request.headers['x-forwarded-proto'] === 'https';

/** Scripts cannot read our cookies (httpOnly), and other websites cannot use them to change something (sameSite). */
export function setCookie(request: Request, response: Response, name: string, value: string, maxAge: number): void {
  response.cookie(name, value, { httpOnly: true, sameSite: 'lax', secure: isHttps(request), maxAge });
}

/** How the database knows this browser. Empty when it has no login. */
export function loginOf(request: Request): string {
  const key = cookie(request, LOGIN_COOKIE);
  return key && hash(key);
}

/** The account that is signed in on this browser. */
export const accountOf = ({ store }: Server, request: Request) => store.accountByLogin(loginOf(request));

export function signedIn(server: Server, request: Request): Account {
  const account = accountOf(server, request);
  if (!account) throw notSignedIn();
  return account;
}

export const changedMeanwhile = () => new Refused(409, 'Your account changed at the same moment. Try again.');

/** Signs this browser in. The database keeps only a hash of the key, so a stolen database opens no account. */
export function startLogin({ store }: Server, request: Request, response: Response, account: Account): void {
  const key = newKey();
  if (!store.addLogin(hash(key), account)) throw changedMeanwhile();
  store.endLogin(loginOf(request));
  setCookie(request, response, LOGIN_COOKIE, key, KEEP_LOGINS);
}

export function endLogin({ store }: Server, request: Request, response: Response): void {
  store.endLogin(loginOf(request));
  setCookie(request, response, LOGIN_COOKIE, '', 0);
}
