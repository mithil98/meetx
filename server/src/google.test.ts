import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { firstCookie, loginCookie, PASSWORD, startTest, type Test } from './testing.ts';

let t: Test;
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); // Wrong answers of Google go to the log.
  t = await startTest();
});
afterEach(() => t.stop());

const me = async (cookie: string) => (await t.as(cookie, 'GET', '/me')).body.me;

test('Google makes an account the first time and finds it the next time', async () => {
  const picture = 'https://lh3.googleusercontent.com/a';
  const priya = { sub: '1', email: 'Priya@gmail.com', name: 'Priya Nair', picture };
  const first = await t.useGoogle('/google?next=abc-defg-hij', priya);
  expect(first.next).toBe('/signin?news=&code=abc-defg-hij');
  expect(await me(loginCookie(first.answer))).toEqual({
    email: 'priya@gmail.com',
    name: 'Priya Nair',
    picture,
    hasGoogle: true,
    hasPassword: false,
  });
  expect(t.others.asked).toMatchObject({
    redirect_uri: `http://${t.address}/api/google/callback`,
    client_secret: 'our-secret',
    code_verifier: expect.stringMatching(/^[0-9a-f]{64}$/),
  });

  // The same person with a new address. Only "sub" counts. A strange "next" does not lead to another website.
  const again = await t.useGoogle('/google?next=//evil.com', { sub: '1', email: 'nair@gmail.com' });
  expect(again.next).toBe('/signin?news=&code=');
  expect((await me(loginCookie(again.answer))).name).toBe('Priya Nair');
});

test('answers of Google that do not fit are refused', async () => {
  for (const [wrong, news] of [
    [{ aud: 'another-app' }, 'google-failed'],
    [{ iss: 'https://evil.com' }, 'google-failed'],
    [{ exp: Date.now() / 1000 - 5 }, 'google-failed'],
    [{ nonce: 'old' }, 'google-failed'],
    [{ email_verified: false }, 'google-email'],
  ] as const) {
    const { next, answer } = await t.useGoogle('/google', { sub: '1', email: 'priya@gmail.com', ...wrong });
    expect(next, JSON.stringify(wrong)).toBe(`/signin?news=${news}&code=`);
    expect(answer.headers.getSetCookie().some((text) => text.startsWith('meetx_login'))).toBe(false);
  }
  // An answer to a question that this browser never asked.
  const { headers } = await t.as('', 'GET', '/google/callback?code=a&state=b');
  expect(headers.get('location')).toBe('/signin?news=google-late&code=');
});

/** MeetX sends no emails, so anybody can make a password account with somebody else's address and wait for them. */
test('Google never shares an account with somebody who only typed the address', async () => {
  const stranger = await t.signUp('Stranger', 'priya@gmail.com');
  const host = await t.newMeeting(stranger);
  await t.open(host);
  const helper = await t.join(host, 'Helper');
  t.others.people = [{ identity: helper.identity }];
  await t.call('PUT', `${host.path}/people/${helper.identity}/host`, { host: true }, host.session);
  await t.call('PATCH', host.path, { settings: { access: 'ask' } }, host.session);

  const { next, answer } = await t.useGoogle('/google', { sub: '1', email: 'priya@gmail.com', name: 'Priya' });
  expect(next).toBe('/signin?news=google-replaced-password&code=');
  expect(await me(loginCookie(answer))).toMatchObject({ hasPassword: false, name: 'Priya' });
  expect(await me(stranger)).toBeNull();
  // Old hosts of this account's meetings have to ask like everybody else, and their call ends.
  for (const { session } of [host, helper]) {
    expect((await t.join(host, 'Stranger', { session })).status).toBe('waiting');
    expect((await t.call('GET', `${host.path}/waiting`, undefined, session)).status).toBe(403);
  }
  expect(t.others.ended).toEqual([`${host.code}.0`]);
});

test('nothing changes when Google replaces a password and the database fails halfway', async () => {
  const priya = await t.signUp('Priya', 'priya@gmail.com');
  const host = await t.newMeeting(priya);
  vi.spyOn(t.server.store, 'changeAccount').mockImplementationOnce(() => {
    throw new Error('the disk is full');
  });
  const { next } = await t.useGoogle('/google', { sub: '1', email: 'priya@gmail.com' });
  expect(next).toBe('/signin?news=google-failed&code=');
  expect((await me(priya)).hasPassword).toBe(true);
  expect((await t.call('GET', `${host.path}/waiting`, undefined, host.session)).status).toBe(200);
});

test('Google and a password can both open an account, if its owner wants that', async () => {
  // Google does not manage this address, so it cannot say who owns it today.
  const arjun = await t.signUp('Arjun', 'arjun@example.com');
  const person = { sub: '2', email: 'arjun@example.com' };
  expect((await t.useGoogle('/google', person)).next).toBe('/signin?news=google-password-first&code=');
  // Signed in with the password and connecting Google on purpose: now it is clear, and both ways work.
  const connected = await t.connectGoogle(person, arjun);
  expect(connected.next).toBe('/signin?news=google-linked&code=');
  const cookie = loginCookie(connected.answer);
  expect(await me(cookie)).toMatchObject({ hasPassword: true, hasGoogle: true });

  // One Google account cannot open two MeetX accounts.
  const sara = await t.signUp('Sara');
  expect((await t.connectGoogle(person, sara)).next).toBe('/signin?news=google-taken&code=');

  const { status, body } = await t.as(cookie, 'DELETE', '/me/google', { password: PASSWORD });
  expect([status, body.hasGoogle]).toEqual([200, false]);
  expect((await t.useGoogle('/google', person)).next).toBe('/signin?news=google-password-first&code=');
});

/** Otherwise somebody at an open browser could add their own Google account and come back whenever they like. */
test('connecting Google needs the password', async () => {
  const priya = await t.signUp('Priya', 'priya@example.com');
  const connect = async (cookie: string, password: string) =>
    (await t.as(cookie, 'POST', '/me/google', { password })).status;
  expect([await connect(priya, 'wrong password'), await connect('', PASSWORD)]).toEqual([403, 401]);

  // Writing the cookie by hand, without the signature that only the right password gives.
  const question = await t.as('', 'GET', '/google');
  const address = question.headers.get('location')!;
  for (const forged of ['connect', 'connect~abc']) {
    const stranger = { sub: '9', email: 'stranger@gmail.com' };
    const { next } = await t.answerAsGoogle(address, firstCookie(question) + forged, stranger, priya);
    expect(next).toBe('/signin?news=google-late&code=');
  }
  // A connected Google account cannot be replaced by another one.
  const { answer } = await t.connectGoogle({ sub: '1', email: 'priya@example.com' }, priya);
  expect(await connect(loginCookie(answer), PASSWORD)).toBe(409);
});

/** People who only use Google have no password to ask for. */
test('Google accounts need a new login for dangerous actions', async () => {
  const priya = loginCookie((await t.useGoogle('/google', { sub: '1', email: 'priya@gmail.com' })).answer);
  const db = new DatabaseSync(`${t.folder}/meetx.db`);
  db.exec('UPDATE logins SET ends_at = ends_at - 11 * 60000');
  expect((await t.as(priya, 'DELETE', '/me', {})).status).toBe(403);
  db.exec('UPDATE logins SET ends_at = ends_at + 11 * 60000');
  db.close();
  // Without a password, Google is the only way in.
  expect((await t.as(priya, 'DELETE', '/me/google', {})).status).toBe(409);
  expect((await t.as(priya, 'DELETE', '/me', {})).status).toBe(204);
});
