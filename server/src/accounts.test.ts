import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hash } from './secrets.ts';
import { loginCookie, PASSWORD, startTest, type Test } from './testing.ts';

let t: Test;
beforeEach(async () => void (t = await startTest()));
afterEach(async () => {
  vi.useRealTimers();
  await t.stop();
});

const me = async (cookie: string) => (await t.as(cookie, 'GET', '/me')).body.me;
const list = async (cookie: string) => (await t.as(cookie, 'GET', '/me/meetings')).body;

test('an account signs in on every device, and out on one', async () => {
  const laptop = await t.signUp('  Priya Nair ', ' Priya@Example.com ');
  expect((await t.as(laptop, 'GET', '/me')).body).toEqual({
    me: { email: 'priya@example.com', name: 'Priya Nair', picture: null, hasPassword: true, hasGoogle: false },
    google: true,
  });
  const phone = loginCookie(await t.signIn('PRIYA@example.com'));
  expect((await t.as(laptop, 'POST', '/logout')).status).toBe(204);
  expect(await me(laptop)).toBeNull();
  expect((await me(phone)).name).toBe('Priya Nair');
  // After 30 days without a new login, the browser is signed out.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 24 * 3_600_000 });
  expect(await me(phone)).toBeNull();
});

test('bad accounts are refused with a reason', async () => {
  await t.signUp('Priya', 'priya@example.com');
  for (const [name, email, password, status] of [
    ['', 'a@example.com', PASSWORD, 400],
    ['A', 'example.com', PASSWORD, 400],
    ['A', 'a@b@example.com', PASSWORD, 400],
    ['A', 'a@example.', PASSWORD, 400],
    ['A', 'a@example', PASSWORD, 400],
    ['A', 'a\u200B@example.com', PASSWORD, 400],
    ['A', 'a@example.com', 'short', 400],
    ['A', 'a@example.com', 'aaaaaaaaaaaa', 400],
    ['A', 'a@example.com', 'Password123', 400],
    ['A', 'a@example.com', 'long '.repeat(50), 400],
    ['A', 'priya@EXAMPLE.com', PASSWORD, 409],
  ] as const) {
    const answer = await t.send('POST', '/api/signup', { name, email, password });
    expect([answer.status, typeof answer.body.error], `${name} ${email} ${password}`).toEqual([status, 'string']);
  }
});

test('guessing a password tells nothing and stops after ten tries', async () => {
  await t.signUp('Priya', 'priya@example.com');
  const unknown = await t.signIn('nobody@example.com');
  // All at the same moment, because that must not give more tries.
  const answers = await Promise.all(Array.from({ length: 12 }, () => t.signIn('priya@example.com', 'wrong password')));
  const count = (status: number) => answers.filter((answer) => answer.status === status).length;
  expect([count(403), count(429)]).toEqual([10, 2]);
  const refused = answers.find((answer) => answer.status === 403)!;
  expect([unknown.status, unknown.body]).toEqual([refused.status, refused.body]);

  // Now even the right password has to wait.
  expect((await t.signIn('priya@example.com')).status).toBe(429);
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
  expect((await t.signIn('priya@example.com')).status).toBe(200);
});

test('a new password signs out the other browsers and ends their host passes', async () => {
  const laptop = await t.signUp('Priya', 'priya@example.com');
  const phone = loginCookie(await t.signIn('priya@example.com'));
  const meeting = await t.newMeeting(phone);
  const change = (current: string) => t.as(laptop, 'PUT', '/me/password', { current, new: 'green kettle 43' });
  expect((await change('not my password')).status).toBe(403);
  expect((await change(PASSWORD)).status).toBe(200);
  expect(await me(phone)).toBeNull();
  expect((await me(laptop)).name).toBe('Priya');
  expect((await t.call('GET', `${meeting.path}/waiting`, undefined, meeting.session)).status).toBe(403);
  expect((await t.signIn('priya@example.com')).status).toBe(403);
  expect((await t.signIn('priya@example.com', 'green kettle 43')).status).toBe(200);
});

/** Somebody who knows the old password must not get in, or bring it back, at the moment when it changes. */
test('an old password does not survive requests at the same moment', async () => {
  const priya = await t.signUp('Priya', 'priya@example.com');
  const stranger = loginCookie(await t.signIn('priya@example.com'));
  const renames = Array.from({ length: 60 }, () => t.as(stranger, 'PATCH', '/me', { name: 'Priya' }));
  const logins = Array.from({ length: 6 }, () => t.signIn('priya@example.com'));
  const deletes = Array.from({ length: 3 }, () => t.as(stranger, 'DELETE', '/me', { password: 'wrong password' }));
  const changed = await t.as(priya, 'PUT', '/me/password', { current: PASSWORD, new: 'green kettle 43' });
  expect(changed.status).toBe(200);
  await Promise.all([...renames, ...deletes]);
  for (const answer of await Promise.all(logins)) {
    if (answer.status === 200) expect(await me(loginCookie(answer))).toBeNull();
  }
  expect((await t.signIn('priya@example.com')).status).toBe(403);
  expect((await me(priya)).name).toBe('Priya');
});

test('an old password cannot open a new login while it changes', async () => {
  const priya = await t.signUp('Priya', 'priya@example.com');
  const { store } = t.server;
  const real = store.accountByEmail.bind(store);
  // The password changes after the server read the account, and before its slow check is ready.
  vi.spyOn(store, 'accountByEmail').mockImplementationOnce((email) => {
    const account = real(email)!;
    queueMicrotask(() => store.changeAccount(account.id, '', (now) => void (now.passwordHash = 'new')));
    return account;
  });
  const answer = await t.signIn('priya@example.com');
  expect(answer.status).toBe(409);
  expect(answer.headers.getSetCookie()).toEqual([]);
  expect(await me(priya)).toBeNull();
});

test('an old password cannot delete the account while it changes', async () => {
  const priya = await t.signUp('Priya', 'priya@example.com');
  const deleting = t.as(priya, 'DELETE', '/me', { password: PASSWORD });
  // The same unlucky moment as above.
  const { store } = t.server;
  const real = store.accountByLogin.bind(store);
  vi.spyOn(store, 'accountByLogin').mockImplementationOnce((login) => {
    const account = real(login)!;
    queueMicrotask(() => store.changeAccount(account.id, login, (now) => void (now.passwordHash = 'new')));
    return account;
  });
  expect((await deleting).status).toBe(409);
  expect((await me(priya)).name).toBe('Priya');
});

test('a list shows my meetings and the meetings I joined', async () => {
  const priya = await t.signUp('Priya');
  const arjun = await t.signUp('Arjun');
  const plan = { startsAt: Date.now() + 3_600_000, minutes: 30 };
  const code = await t.create(priya, { title: 'Demo', plan });
  expect(await list(priya)).toMatchObject([{ title: 'Demo', plan, host: true }]);
  expect(await list(arjun)).toEqual([]);
  expect((await list('')).error).toBe('Sign in first.');

  // Arjun walks in after Priya opens the meeting, so it is in Arjun's list too.
  const { session } = (await t.as(priya, 'POST', `/meetings/${code}/join`, { name: '' })).body;
  t.others.people = [{ identity: 'priya' }, { identity: 'arjun' }];
  await t.call('PATCH', `/${code}`, { settings: { access: 'open' } }, session);
  await t.as(arjun, 'POST', `/meetings/${code}/join`, { name: '' });
  expect(await list(arjun)).toMatchObject([{ code, host: false, people: 2 }]);

  // Only Priya may change it. When Arjun deletes it, only Arjun's list changes.
  const change = async (cookie: string) =>
    (await t.as(cookie, 'PUT', `/me/meetings/${code}`, { title: 'Final demo', plan: null })).status;
  expect([await change(arjun), await change(priya)]).toEqual([403, 204]);
  expect(await list(arjun)).toMatchObject([{ title: 'Final demo', plan: null }]);
  expect((await t.as(arjun, 'DELETE', `/me/meetings/${code}`)).status).toBe(204);
  expect([(await list(arjun)).length, (await list(priya)).length]).toEqual([0, 1]);
  expect((await t.as(priya, 'DELETE', `/me/meetings/${code}`)).status).toBe(204);
  expect((await t.call('GET', `/${code}`)).status).toBe(404);
  // A meeting that nobody ever joined has no room on the video server.
  expect((await t.as(priya, 'DELETE', `/me/meetings/${await t.create(priya)}`)).status).toBe(204);
  // The list still opens when the video server does not answer.
  await t.create(priya);
  t.others.broken = true;
  expect(await list(priya)).toMatchObject([{ people: 0 }]);
});

test('impossible times are refused', async () => {
  const priya = await t.signUp();
  const now = Date.now();
  for (const [startsAt, minutes] of [[now + 2 * 365 * 86_400_000, 30], [now, 0], [now, 100_000], [-5, 30]]) {
    expect((await t.as(priya, 'POST', '/meetings', { plan: { startsAt, minutes } })).status).toBe(400);
  }
  expect((await t.as(priya, 'POST', '/me/meetings', { meetings: [{ code: 'x', at: -1 }] })).status).toBe(400);
});

/** Before accounts, only the host key in the browser proved who the host is. */
test('meetings from before accounts move to the account of the person with the host key', async () => {
  const data = { code: 'abc-defg-hij', title: 'Old', hostKeyHash: hash('host-key'), settings: {}, hosts: [], removed: [] };
  const db = new DatabaseSync(`${t.folder}/meetx.db`);
  db.prepare('INSERT INTO meetings VALUES (?, ?, ?)').run(data.code, JSON.stringify(data), Date.now());
  db.close();
  const bring = async (cookie: string, hostKey: string) => {
    const meetings = [{ code: data.code, hostKey, at: 5 }, { code: 'zzz-zzzz-zzz', at: 5 }];
    expect((await t.as(cookie, 'POST', '/me/meetings', { meetings })).status).toBe(204);
  };
  const [arjun, priya] = [await t.signUp('Arjun'), await t.signUp('Priya')];
  await bring(arjun, 'wrong');
  await bring(priya, 'host-key');
  await bring(arjun, 'host-key'); // The key does not take a meeting away from its owner.
  expect(await list(priya)).toMatchObject([{ host: true, usedAt: 5 }]);
  expect(await list(arjun)).toMatchObject([{ host: false }]);
});

test('a deleted account takes its meetings with it', async () => {
  const priya = await t.signUp('Priya', 'priya@example.com');
  const meeting = await t.newMeeting(priya);
  t.others.people = [{ identity: 'sara' }];
  expect((await t.as(priya, 'DELETE', '/me', { password: 'wrong password' })).status).toBe(403);
  expect((await t.as(priya, 'DELETE', '/me', { password: PASSWORD })).status).toBe(204);
  expect(await me(priya)).toBeNull();
  expect(t.others.ended).toEqual([`${meeting.code}.0`]);
  expect((await t.call('GET', meeting.path)).status).toBe(404);
  await t.signUp('Priya', 'priya@example.com'); // The address is free again.
});

test('other websites cannot change anything', async () => {
  const priya = await t.signUp();
  for (const [from, status] of [['cross-site', 403], ['same-site', 403], ['same-origin', 204]] as const) {
    const answer = await t.send('POST', '/api/logout', undefined, { Cookie: priya, 'Sec-Fetch-Site': from });
    expect(answer.status, from).toBe(status);
  }
});

test('cookies stay on HTTPS when the website uses it', async () => {
  const answer = await t.send('POST', '/api/logout', undefined, { 'X-Forwarded-Proto': 'https' });
  expect(answer.headers.getSetCookie()[0]).toContain('; Secure');
  expect(answer.headers.get('strict-transport-security')).toBe('max-age=31536000');
  expect((await t.send('POST', '/api/logout')).headers.getSetCookie()[0]).not.toContain('Secure');
});
