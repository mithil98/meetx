// For the tests of the whole server. A small web server stands in for the LiveKit video server and for Google.
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server as WebServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { expect } from 'vitest';
import { createApp } from './app.ts';
import type { Config } from './config.ts';
import { makeServer } from './server.ts';

// biome-ignore lint: tests look at many kinds of answers
type Json = any;
export type Answer = { status: number; headers: Headers; body: Json };
export const PASSWORD = 'blue kettle 42';

/** Lets a test hold back one kind of answer, so it can do two actions at once. */
class Gate {
  #open: () => void = () => {};
  passed: Promise<void> = Promise.resolve();
  close() {
    this.passed = new Promise((open) => (this.#open = open));
  }
  open() {
    this.#open();
  }
}

type Person = { identity: string; attributes?: Record<string, string>; tracks?: Json[] };

class FakeOthers {
  people: Person[] = [];
  /** The last information that people in the call got. */
  info: Json;
  /** People whose update fails, as if they just left. */
  leaving = new Set<string>();
  updated: Json[] = [];
  muted: string[] = [];
  rooms: string[] = [];
  ended: string[] = [];
  broken = false;
  createGate = new Gate();
  listGate = new Gate();
  /** What Google says about the person who signs in, and the last question that Google got. */
  person: Json;
  asked: Record<string, string> = {};

  async video(action: string, question: Json): Promise<[number, Json]> {
    if (this.broken) return [503, { code: 'unavailable', msg: 'broken for this test' }];
    switch (action) {
      case 'CreateRoom':
        await this.createGate.passed;
        this.rooms.push(question.name);
        return [200, { name: question.name }];
      case 'ListRooms':
        return [200, { rooms: question.names.map((name: string) => ({ name, numParticipants: this.people.length })) }];
      case 'ListParticipants':
        await this.listGate.passed;
        return [200, { participants: this.people }];
      case 'UpdateRoomMetadata':
        this.info = JSON.parse(question.metadata);
        return [200, {}];
      case 'UpdateParticipant':
        if (this.leaving.has(question.identity)) return [404, { code: 'not_found', msg: 'participant does not exist' }];
        this.updated.push(question);
        return [200, {}];
      case 'MutePublishedTrack':
        this.muted.push(question.trackSid);
        return [200, {}];
      case 'DeleteRoom':
        if (!this.rooms.includes(question.room)) return [404, { code: 'not_found', msg: 'requested room does not exist' }];
        this.ended.push(question.room);
        return [200, {}];
      default:
        return [200, {}];
    }
  }

  /** Google's part of "Continue with Google". Only the middle part of the token is read. */
  google(question: string): [number, Json] {
    this.asked = Object.fromEntries(new URLSearchParams(question));
    const middle = Buffer.from(JSON.stringify(this.person)).toString('base64url');
    return this.person ? [200, { id_token: `head.${middle}.signature` }] : [400, { error: 'invalid_grant' }];
  }
}

async function textOf(request: IncomingMessage): Promise<string> {
  let text = '';
  for await (const part of request) text += part;
  return text;
}

const listen = (server: WebServer) =>
  new Promise<string>((done) =>
    server.listen(0, '127.0.0.1', () => done(`127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );

export type Host = { path: string; code: string; identity: string; session: string; cookie: string };

export async function startTest(change: Partial<Config> = {}) {
  const others = new FakeOthers();
  const fake = createServer(async (request, response) => {
    const text = await textOf(request);
    const action = request.url!.split('/').at(-1)!;
    const [status, answer] = action === 'token' ? others.google(text) : await others.video(action, JSON.parse(text));
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer));
  });
  const fakeAddress = await listen(fake);

  const folder = mkdtempSync(joinPath(tmpdir(), 'meetx-test-'));
  const config: Config = {
    host: '',
    port: 0,
    apiKey: 'key',
    apiSecret: 'a secret that is long enough for LiveKit',
    livekitUrl: `ws://${fakeAddress}`,
    livekitInternalUrl: `ws://${fakeAddress}`,
    dataFolder: folder,
    proxies: 0,
    google: { clientId: 'our-app', clientSecret: 'our-secret', tokenUrl: `http://${fakeAddress}/token` },
    ...change,
  };
  const server = makeServer(config);
  const web = createServer(createApp(server));
  const address = await listen(web);

  /** Any request to the server. */
  async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const answer = await fetch(`http://${address}${path}`, {
      method,
      redirect: 'manual',
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await answer.text();
    let json: Json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Not every answer has text.
    }
    return { status: answer.status, headers: answer.headers, body: json };
  }

  /** The browser that got a session also sends its login cookie, so remember them together. */
  const cookies = new Map<string, string>();

  /** A request from somebody in a call, who has a session for that meeting. */
  const call = (method: string, path: string, body?: unknown, session = '') =>
    send(method, `/api/meetings${path}`, body, {
      Authorization: `Bearer ${session}`,
      Cookie: cookies.get(session) ?? '',
    });

  /** A request from a browser that is signed in with this cookie. */
  async function as(cookie: string, method: string, path: string, body?: unknown) {
    const answer = await send(method, `/api${path}`, body, { Cookie: cookie });
    if (answer.body?.session) cookies.set(answer.body.session, cookie);
    return answer;
  }

  /** Makes an account and returns the cookie of the browser that made it. */
  async function signUp(name = 'Priya', email = `${crypto.randomUUID()}@example.com`): Promise<string> {
    const answer = await send('POST', '/api/signup', { name, email, password: PASSWORD });
    expect(answer.status).toBe(201);
    return loginCookie(answer);
  }

  const signIn = (email: string, password = PASSWORD, headers = {}) =>
    send('POST', '/api/login', { email, password }, headers);

  async function create(cookie: string, details: unknown = {}): Promise<string> {
    const answer = await as(cookie, 'POST', '/meetings', details);
    expect(answer.status).toBe(201);
    return answer.body.code;
  }

  /** A new account with a new meeting, and its owner in the call. */
  async function newMeeting(cookie?: string): Promise<Host> {
    const owner = cookie ?? (await signUp());
    const code = await create(owner);
    const { body } = await as(owner, 'POST', `/meetings/${code}/join`, { name: '' });
    expect(body.status).toBe('joined');
    return { path: `/${code}`, code, identity: body.identity, session: body.session, cookie: owner };
  }

  const join = async (meeting: Host, name: string, more = {}) =>
    (await call('POST', `${meeting.path}/join`, { name, ...more })).body;

  const open = (meeting: Host) => call('PATCH', meeting.path, { settings: { access: 'open' } }, meeting.session);

  /** What Google does after the browser went to its page. Returns where the browser ends, and its login. */
  async function answerAsGoogle(address: string, googleCookie: string, person: Json, cookie: string) {
    const question = new URL(address).searchParams;
    others.person = {
      iss: 'https://accounts.google.com',
      aud: 'our-app',
      exp: Date.now() / 1000 + 60,
      nonce: question.get('nonce'),
      email_verified: true,
      ...person,
    };
    const back = `/google/callback?code=abc&state=${question.get('state')}`;
    const answer = await as(`${googleCookie}; ${cookie}`, 'GET', back);
    return { next: answer.headers.get('location'), answer };
  }

  /** Everything that happens when somebody presses "Continue with Google". */
  async function useGoogle(path: string, person: Json, cookie = '') {
    const answer = await as(cookie, 'GET', path);
    return answerAsGoogle(answer.headers.get('location')!, firstCookie(answer), person, cookie);
  }

  /** The same for "Connect Google" in an account. */
  async function connectGoogle(person: Json, cookie: string) {
    const answer = await as(cookie, 'POST', '/me/google', { password: PASSWORD });
    return answerAsGoogle(answer.body.address, firstCookie(answer), person, cookie);
  }

  async function stop() {
    others.createGate.open();
    others.listGate.open();
    web.closeAllConnections();
    fake.closeAllConnections();
    await Promise.all([web, fake].map((one) => new Promise((done) => one.close(done))));
    server.store.close();
    rmSync(folder, { recursive: true, force: true });
  }

  return {
    address,
    folder,
    server,
    others,
    send,
    call,
    as,
    signUp,
    signIn,
    create,
    newMeeting,
    join,
    open,
    answerAsGoogle,
    useGoogle,
    connectGoogle,
    stop,
  };
}
export type Test = Awaited<ReturnType<typeof startTest>>;

export const firstCookie = (answer: Answer) => answer.headers.getSetCookie()[0]!.split(';')[0]!;

export function loginCookie(answer: Answer): string {
  const login = answer.headers.getSetCookie().find((text) => text.startsWith('meetx_login='));
  expect(login).toContain('; HttpOnly; SameSite=Lax');
  return login!.split(';')[0]!;
}

/** What the video server reads in the token of a person. */
export const insideToken = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString());
