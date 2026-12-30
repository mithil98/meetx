// "Continue with Google". The browser goes to Google and comes back with a code. This server gives the code to
// Google and gets the person's name and email address. Google calls this the "authorization code flow".
import { createHash, randomUUID } from 'node:crypto';
import { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import { cleanText } from './checks.ts';
import type { Google } from './config.ts';
import { accountOf, cookie, isHttps, setCookie, startLogin } from './logins.ts';
import { hash, newKey, same, sign } from './secrets.ts';
import type { Server } from './server.ts';
import { type Account, startNewCall } from './store.ts';

const SIGN_IN_PAGE = 'https://accounts.google.com/o/oauth2/v2/auth';
const COOKIE = 'meetx_google';
const TIME_TO_SIGN_IN = 10 * 60_000;

/** Ends the sign-in. The browser app has a sentence for each kind of news. */
class Stop extends Error {}

/**
 * Three values that prove that an answer belongs to a question from this same browser. The browser keeps one
 * secret in a cookie, and the values are made from it. So this server has nothing to remember.
 */
function proofFrom(secret: string) {
  const make = (name: string) => hash(`google-${name}:${secret}`);
  return {
    /** Comes back in the address. */
    state: make('state'),
    /** Comes back inside Google's signed answer. */
    nonce: make('nonce'),
    /** Google gets a hash of it now and the value itself later (PKCE). A stolen code is useless without it. */
    verifier: make('verifier'),
  };
}
type Proof = ReturnType<typeof proofFrom>;

/**
 * Google sends people back to this address. It must be in the list of the Google Cloud project,
 * so a false Host header leads nowhere.
 */
const callbackAddress = (request: Request) =>
  `${isHttps(request) ? 'https' : 'http'}://${request.headers.host ?? 'localhost:3001'}/api/google/callback`;

/** Only letters and dashes, so nobody can use our address to send people to another website. */
const isCode = (text: string) => /^[a-z-]{12}$/.test(text);

/** Opens the sign-in page, or the next page for somebody who is signed in. */
function tell(response: Response, news: string, next: string): void {
  response.redirect(303, `/signin?news=${news}&code=${isCode(next) ? next : ''}`);
}

/**
 * Returns the address of Google's page and sets the cookie that belongs to it. `next` says what happens afterwards.
 * Returns undefined when Google is not set up.
 */
export function questionForGoogle(
  { config: { google } }: Server,
  request: Request,
  response: Response,
  next: (secret: string) => string,
): string | undefined {
  if (!google) return undefined;
  const secret = newKey();
  const { state, nonce, verifier } = proofFrom(secret);
  const question = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: callbackAddress(request),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  setCookie(request, response, COOKIE, `${secret}.${next(secret)}`, TIME_TO_SIGN_IN);
  return `${SIGN_IN_PAGE}?${question}`;
}

/** Not a meeting code, because it is shorter. */
const CONNECT = 'connect';

/**
 * Proves that this person typed their password before they went to Google. Somebody who only found an open
 * browser can write a cookie there, but cannot make this signature.
 */
export const permit = ({ config }: Server, { id }: Account, secret: string) =>
  `${CONNECT}~${sign(`${CONNECT}:${id}:${secret}`, config.apiSecret)}`;

export function googleRoutes(server: Server): Router {
  const router = Router();

  router.get('/google', (request, response) => {
    /** The meeting to open afterwards. */
    const wanted = String(request.query.next ?? '');
    const next = isCode(wanted) ? wanted : '';
    const address = questionForGoogle(server, request, response, () => next);
    if (address) response.redirect(303, address);
    else tell(response, 'google-off', next);
  });

  router.get('/google/callback', async (request, response) => {
    const [secret = '', next = ''] = cookie(request, COOKIE).split('.');
    setCookie(request, response, COOKIE, '', 0);
    try {
      const [account, news] = await finish(server, request, secret, next);
      startLogin(server, request, response, account);
      tell(response, news, next);
    } catch (problem) {
      if (!(problem instanceof Stop)) console.error('Google sign-in:', problem);
      tell(response, problem instanceof Stop ? problem.message : 'google-failed', next);
    }
  });

  return router;
}

/** Returns the account, and news for the person if there is something to tell. */
async function finish(server: Server, request: Request, secret: string, next: string): Promise<[Account, string]> {
  const { google } = server.config;
  if (!google) throw new Stop('google-off');
  const proof = proofFrom(secret);
  const { code, state, error } = request.query;
  if (!secret || !same(proof.state, String(state))) throw new Stop('google-late');
  if (error === 'access_denied') throw new Stop('google-stopped');
  const person = await askGoogle(google, String(code), callbackAddress(request), proof);
  if (!next.startsWith(CONNECT)) return googleAccount(server, person);
  const mine = accountOf(server, request);
  if (!mine || !same(next, permit(server, mine, secret))) throw new Stop('google-late');
  return [connect(server, mine, person), 'google-linked'];
}

/** Somebody who is signed in with a password adds Google. The two email addresses may be different. */
function connect({ store }: Server, mine: Account, person: Person): Account {
  if (store.accountByGoogleId(person.sub)) throw new Stop('google-taken');
  return store.changeAccount(mine.id, '', (account) => {
    account.googleId = person.sub;
    account.picture = person.picture;
  });
}

async function askGoogle(google: Google, code: string, address: string, proof: Proof): Promise<Person> {
  const answer = await fetch(google.tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: address,
      code_verifier: proof.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  // Says for example "invalid_client" when the secret in .env is wrong.
  if (!answer.ok) throw new Error(await answer.text());
  const { id_token: token } = z.object({ id_token: z.string() }).parse(await answer.json());
  return readIdToken(token, google.clientId, proof.nonce);
}

/** What Google tells us. "sub" is Google's own number for the person, and "hd" the company that manages the address. */
const Person = z.object({
  sub: z.string().min(1),
  email: z.string(),
  email_verified: z.boolean().default(false),
  name: z.string().default(''),
  picture: z.string().nullable().default(null),
  hd: z.string().optional(),
});
type Person = z.infer<typeof Person>;

/**
 * Reads the ID token. We do not check its signature: it came straight from Google over HTTPS, and Google's own guide
 * says that this is enough. We still check that it is new, for us, and an answer to our question.
 */
function readIdToken(token: string, clientId: string, nonce: string): Person {
  const data = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString());
  const about = z.object({ iss: z.string(), aud: z.string(), exp: z.number(), nonce: z.string() }).parse(data);
  const fromGoogle = ['https://accounts.google.com', 'accounts.google.com'].includes(about.iss);
  const good = fromGoogle && about.aud === clientId && about.exp * 1000 > Date.now() && same(about.nonce, nonce);
  if (!good) throw new Error('This ID token is old, or for somebody else.');
  return Person.parse(data);
}

/** Finds or makes the account of this person. Also returns news for them, or "" when all is as usual. */
async function googleAccount({ store, video }: Server, person: Person): Promise<[Account, string]> {
  const { sub, picture } = person;
  const known = store.accountByGoogleId(sub);
  if (known) return [store.changeAccount(known.id, '', (account) => void (account.picture = picture)), ''];
  if (!person.email_verified) throw new Stop('google-email');
  const email = person.email.toLowerCase();
  const name = [...(cleanText(person.name) || email.split('@')[0]!)].slice(0, 60).join('');

  const old = store.accountByEmail(email);
  if (!old) {
    const account: Account = { id: randomUUID(), email, name, passwordHash: null, googleId: sub, picture };
    if (!store.addAccount(account)) throw new Stop('google-failed');
    return [account, ''];
  }

  // This address already has an account. We never checked who made it, because MeetX sends no emails.
  // Somebody could have used another person's address and be waiting for them.
  const googleManagesIt = email.endsWith('@gmail.com') || person.hd !== undefined;
  if (!googleManagesIt) throw new Stop('google-password-first');
  // Google proves who owns the address. Every older way into the account and its meetings stops working.
  const owned = store.owned(old.id);
  const account = store.inOneStep(() => {
    for (const { code } of owned) store.change(code, startNewCall);
    return store.changeAccount(old.id, '', (now) => {
      Object.assign(now, { name, passwordHash: null, googleId: sub, picture });
    });
  });
  await video.endAll(owned);
  return [account, 'google-replaced-password'];
}
