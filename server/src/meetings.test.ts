import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hash, writePass } from './secrets.ts';
import { insideToken, startTest, type Test } from './testing.ts';

let t: Test;
beforeEach(async () => void (t = await startTest()));
afterEach(async () => {
  vi.useRealTimers();
  await t.stop();
});

/** Makes the server believe that time passed. */
const timePasses = (minutes: number) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + minutes * 60_000 });
const moment = () => new Promise((done) => setTimeout(done, 100));

test('removing a person is not undone by another host action at the same time', async () => {
  const host = await t.newMeeting();
  await t.open(host);
  const sara = await t.join(host, 'Sara');
  const dev = await t.join(host, 'Dev');
  t.others.people = [host, sara, dev].map(({ identity }) => ({ identity }));

  t.others.listGate.close();
  const makeHost = t.call('PUT', `${host.path}/people/${sara.identity}/host`, { host: true }, host.session);
  await moment();
  const remove = t.call('DELETE', `${host.path}/people/${dev.identity}`, undefined, host.session);
  await moment();
  t.others.listGate.open();
  expect([(await makeHost).status, (await remove).status]).toEqual([204, 204]);

  expect((await t.join(host, 'Dev', { session: dev.session })).status).toBe('waiting');
  // Sara is a host now.
  expect((await t.call('GET', `${host.path}/waiting`, undefined, sara.session)).body[0].name).toBe('Dev');
});

test('somebody who joins does not bring back old settings', async () => {
  const host = await t.newMeeting();
  t.others.people = [{ identity: host.identity }];
  t.others.createGate.close();
  const joining = t.as(host.cookie, 'POST', `/meetings${host.path}/join`, { name: '', session: host.session });
  await moment();
  await t.call('PATCH', host.path, { settings: { allowChat: false } }, host.session);
  t.others.createGate.open();
  expect((await joining).body.status).toBe('joined');
  expect(t.others.info.settings.allowChat).toBe(false);
});

test('a waiting person may be silent for a minute, because browsers slow down hidden tabs', async () => {
  const host = await t.newMeeting();
  const { requestId } = await t.join(host, 'Arjun');
  timePasses(1.2);
  expect((await t.call('GET', `${host.path}/requests/${requestId}`)).body.status).toBe('waiting');
  // Somebody who really left disappears after a while.
  timePasses(5);
  expect((await t.call('GET', `${host.path}/waiting`, undefined, host.session)).body).toEqual([]);
});

test('an unknown request is not a no from the host, and a person can stop waiting', async () => {
  const host = await t.newMeeting();
  const news = async (id: string) => (await t.call('GET', `${host.path}/requests/${id}`)).body.status;
  const list = async () => (await t.call('GET', `${host.path}/waiting`, undefined, host.session)).body;
  expect(await news('unknown')).toBe('expired');

  const first = await t.join(host, 'Arjun');
  await t.call('DELETE', `${host.path}/requests/${first.requestId}`);
  expect(await list()).toEqual([]);

  const second = await t.join(host, 'Arjun');
  await t.call('POST', `${host.path}/waiting`, { ids: [second.requestId], admit: false }, host.session);
  expect(await news(second.requestId)).toBe('denied');

  const third = await t.join(host, 'Arjun');
  await t.call('POST', `${host.path}/waiting`, { ids: [third.requestId], admit: true }, host.session);
  expect(await news(third.requestId)).toBe('joined');
  expect(await news(third.requestId)).toBe('expired');
});

test('guests cannot do host actions', async () => {
  const host = await t.newMeeting();
  await t.open(host);
  const guest = await t.join(host, 'Sara');
  const other = await t.newMeeting();
  const forged = writePass({ ...JSON.parse(Buffer.from(host.session.split('.')[0]!, 'base64url').toString()) }, 'guess');
  for (const session of ['', guest.session, other.session, forged, 'a.b.c']) {
    for (const [method, path, body] of [
      ['GET', '/waiting'],
      ['POST', '/waiting', { ids: [], admit: true }],
      ['PATCH', '', { title: 'Mine' }],
      ['POST', '/mute', { source: 'mic' }],
      ['POST', '/lower-hands', {}],
      ['PUT', '/people/somebody/host', { host: true }],
      ['PUT', '/people/somebody/signs', { allowed: false }],
      ['DELETE', '/people/somebody'],
      ['POST', '/end'],
    ] as const) {
      expect((await t.call(method, host.path + path, body, session)).status, `${method} ${path}`).toBe(403);
    }
  }
});

test('new permissions reach the others when one person just left', async () => {
  const host = await t.newMeeting();
  t.others.people = ['gone', 'sara', 'dev'].map((identity) => ({ identity }));
  t.others.leaving.add('gone');
  const answer = await t.call('PATCH', host.path, { settings: { allowMic: false } }, host.session);
  expect(answer.status).toBe(204);
  expect(t.others.updated.map((update) => update.identity).sort()).toEqual(['dev', 'sara']);
  const { canPublishSources } = t.others.updated[0].permission;
  expect(canPublishSources).not.toContain('MICROPHONE');
  expect(canPublishSources).toContain('CAMERA');
});

test('a host controls sign language captions', async () => {
  const host = await t.newMeeting();
  t.others.people = [{ identity: host.identity }, { identity: 'sara' }];
  const signs = (person: string, allowed: boolean) =>
    t.call('PUT', `${host.path}/people/${person}/signs`, { allowed }, host.session);
  await t.call('PATCH', host.path, { settings: { allowSigns: false } }, host.session);
  expect(t.others.info.settings).toMatchObject({ allowSigns: false, showSigns: true });
  // Twice, but she is in the list only once.
  for (let i = 0; i < 2; i++) expect((await signs('sara', false)).status).toBe(204);
  expect(t.others.info.signsOff).toEqual(['sara']);
  await signs('sara', true);
  expect(t.others.info.signsOff).toEqual([]);
  expect((await signs('nobody', false)).status).toBe(404);
});

test('bad requests get an answer that the app can show', async () => {
  const host = await t.newMeeting();
  const long = [{ name: 'x'.repeat(61) }, { name: 'x'.repeat(30_000) }];
  for (const body of [undefined, null, {}, { name: '  ' }, { name: 5 }, ...long]) {
    const answer = await t.call('POST', `${host.path}/join`, body);
    expect([answer.status, typeof answer.body.error]).toEqual([400, 'string']);
  }
  for (const [method, path] of [['GET', '/zzz-zzzz-zzz'], ['GET', '/a/b/c/d'], ['PUT', '']] as const) {
    const answer = await t.call(method, path);
    expect([answer.status, typeof answer.body.error], `${method} ${path}`).toEqual([404, 'string']);
  }
  expect((await t.call('GET', '/%zz')).status).toBe(400);
});

/** A row exactly as an earlier version saved it. Meetings must survive the update. */
test('meetings from an earlier version still open', () => {
  const row = `{"code":"abc-defg-hij","title":"Team","hostKeyHash":"h","settings":{"access":"locked","allowMic":true,"allowCamera":true,"allowScreen":false,"allowChat":true,"allowReactions":true},"hosts":["a"],"removed":["b"]}`;
  const db = new DatabaseSync(`${t.folder}/meetx.db`);
  db.prepare("INSERT INTO meetings VALUES ('abc-defg-hij', ?, 9999999999999)").run(row);
  db.close();
  expect(t.server.store.find('abc-defg-hij')).toEqual({
    code: 'abc-defg-hij',
    title: 'Team',
    hostKeyHash: 'h',
    owner: null,
    plan: null,
    call: 0,
    hosts: ['a'],
    removed: ['b'],
    removedAccounts: [],
    signsOff: [],
    settings: {
      access: 'locked',
      allowMic: true,
      allowCamera: true,
      allowScreen: false,
      allowChat: true,
      allowReactions: true,
      allowSigns: true,
      showSigns: true,
    },
  });
});

test('only people with an account start meetings, and they are host on every device', async () => {
  expect((await t.as('', 'POST', '/meetings', {})).status).toBe(401);
  const priya = await t.signUp('Priya Nair');
  const code = await t.create(priya, { title: ' Team ' });
  expect((await t.as(priya, 'GET', `/meetings/${code}`)).body).toMatchObject({ title: 'Team', host: true });
  expect((await t.as('', 'GET', `/meetings/${code}`)).body.host).toBe(false);

  // Another browser, no session. The typed name does not count.
  const joined = (await t.as(priya, 'POST', `/meetings/${code}/join`, { name: 'Somebody' })).body;
  const list = () => t.call('GET', `/${code}/waiting`, undefined, joined.session);
  expect((await list()).status).toBe(200);
  expect(insideToken(joined.token).name).toBe('Priya Nair');

  // Others have to wait, and the host sees who has an account.
  const arjun = await t.signUp('Arjun Mehta');
  await t.as(arjun, 'POST', `/meetings/${code}/join`, { name: 'Priya Nair' });
  await t.as('', 'POST', `/meetings/${code}/join`, { name: 'Sara' });
  expect((await list()).body).toMatchObject([
    { name: 'Arjun Mehta', signedIn: true },
    { name: 'Sara', signedIn: false },
  ]);
});

test('meetings from before accounts still have a host with a key', async () => {
  const { store } = t.server;
  const old = await t.newMeeting();
  store.change(old.code, (meeting) => Object.assign(meeting, { owner: null, hosts: [], hostKeyHash: hash('host-key') }));
  expect((await t.join(old, 'Priya', { hostKey: 'wrong' })).status).toBe('waiting');
  const { session } = await t.join(old, 'Priya', { hostKey: 'host-key' });
  expect((await t.call('GET', `${old.path}/waiting`, undefined, session)).status).toBe(200);
});

// The problems of the security report

test('nobody can change their own name during a call, and small facts go through the server', async () => {
  const host = await t.newMeeting();
  await t.open(host);
  const guest = await t.join(host, 'Mallory');
  expect(insideToken(guest.token).video.canUpdateOwnMetadata).toBe(false);
  t.others.people = [{ identity: host.identity }, { identity: guest.identity }];
  await t.call('PATCH', host.path, { title: 'New' }, host.session);
  expect(t.others.updated.every((update) => !update.permission.canUpdateMetadata)).toBe(true);

  t.others.updated = [];
  const status = (body: unknown, session: string) => t.call('PATCH', `${host.path}/me`, body, session);
  expect((await status({ hand: true, signs: false, name: 'Priya' }, guest.session)).status).toBe(204);
  expect(t.others.updated).toHaveLength(1);
  expect(t.others.updated[0].identity).toBe(guest.identity);
  expect(t.others.updated[0].name ?? '').toBe('');
  expect(Object.keys(t.others.updated[0].attributes).sort()).toEqual(['hand', 'signs']);
  expect(Number(t.others.updated[0].attributes.hand)).toBeGreaterThan(Date.now() - 60_000);
  expect((await status({ hand: true }, '')).status).toBe(403);
});

test('a removed person cannot walk back into an open meeting, not even as somebody new', async () => {
  const host = await t.newMeeting();
  await t.open(host);
  const arjun = await t.signUp('Arjun');
  const joinAs = async (cookie: string, body = {}) =>
    (await t.as(cookie, 'POST', `/meetings/${host.code}/join`, { name: 'Dev', ...body })).body;
  const guest = await joinAs(arjun);
  expect(guest.status).toBe('joined');
  t.others.people = [{ identity: host.identity }];
  await t.call('DELETE', `${host.path}/people/${guest.identity}`, undefined, host.session);
  expect(t.others.info.settings.access).toBe('ask');
  expect((await joinAs('')).status).toBe('waiting');

  // The host opens the meeting again. New people walk in, but the removed account still has to ask.
  await t.open(host);
  expect((await joinAs('')).status).toBe('joined');
  expect((await joinAs('', { session: guest.session })).status).toBe('waiting');
  const { status, requestId } = await joinAs(arjun);
  expect(status).toBe('waiting');
  // The host lets Arjun in again. After that, a page refresh does not ask once more.
  await t.call('POST', `${host.path}/waiting`, { ids: [requestId], admit: true }, host.session);
  const back = (await t.as(arjun, 'GET', `/meetings${host.path}/requests/${requestId}`)).body;
  expect(back.status).toBe('joined');
  expect((await joinAs(arjun, { session: back.session })).status).toBe('joined');
});

test('a pass works for one call and one day', async () => {
  const host = await t.newMeeting();
  await t.open(host);
  const guest = await t.join(host, 'Dev');
  await t.call('PATCH', host.path, { settings: { access: 'locked' } }, host.session);
  const back = async () => (await t.call('POST', `${host.path}/join`, { name: 'Dev', session: guest.session })).status;
  expect(await back()).toBe(200); // For example after a page refresh.
  timePasses(24 * 60 + 1);
  expect(await back()).toBe(403);
  vi.useRealTimers();
  expect(await back()).toBe(200);

  const rooms = t.others.rooms.length;
  expect((await t.call('POST', `${host.path}/end`, undefined, host.session)).status).toBe(204);
  expect(await back()).toBe(403);
  expect(t.others.rooms).toHaveLength(rooms); // The ended call did not start again.
  expect((await t.call('GET', `${host.path}/waiting`, undefined, host.session)).status).toBe(403);
  // The owner starts the next call in a new room, so old tokens of the video server do not fit either.
  const next = (await t.as(host.cookie, 'POST', `/meetings${host.path}/join`, { name: '' })).body;
  expect(t.others.ended).toEqual([`${host.code}.0`]);
  expect(insideToken(next.token).video.room).toBe(`${host.code}.1`);
});

test('somebody who joins at the moment when the host ends the call does not start it again', async () => {
  const host = await t.newMeeting();
  await t.open(host);
  t.others.createGate.close();
  const joining = t.call('POST', `${host.path}/join`, { name: 'Dev' });
  await moment();
  expect((await t.call('POST', `${host.path}/end`, undefined, host.session)).status).toBe(204);
  t.others.createGate.open();
  expect((await joining).status).toBe(409);
});

test('a host can try again when the call could not be ended', async () => {
  const host = await t.newMeeting();
  const end = async () => (await t.call('POST', `${host.path}/end`, undefined, host.session)).status;
  t.others.broken = true;
  expect(await end()).toBe(502);
  t.others.broken = false;
  expect(await end()).toBe(204);
});

test('the owner loses the host buttons after signing out', async () => {
  const host = await t.newMeeting();
  const waiting = async () => (await t.call('GET', `${host.path}/waiting`, undefined, host.session)).status;
  expect(await waiting()).toBe(200);
  // A stolen pass is useless in another browser.
  const stolen = await t.send('GET', `/api/meetings${host.path}/waiting`, undefined, { Authorization: `Bearer ${host.session}` });
  expect(stolen.status).toBe(403);
  await t.as(host.cookie, 'POST', '/logout');
  expect(await waiting()).toBe(403);
  expect((await t.join(host, 'Somebody', { session: host.session })).status).toBe('waiting');
});

test('the list of hosts does not grow without an end', async () => {
  const host = await t.newMeeting();
  const joinAgain = (body = {}) => t.as(host.cookie, 'POST', `/meetings${host.path}/join`, { name: '', ...body });
  const hosts = () => t.server.store.find(host.code).hosts.length;
  await joinAgain({ session: host.session });
  expect(hosts()).toBe(1); // The same tab is the same person.
  for (let i = 0; i < 60; i++) await joinAgain();
  expect(hosts()).toBe(50);
});

test('stopping a shared screen also stops its sound', async () => {
  const host = await t.newMeeting();
  const tracks = [
    { sid: 'picture', source: 'SCREEN_SHARE' },
    { sid: 'sound', source: 'SCREEN_SHARE_AUDIO' },
    { sid: 'mic', source: 'MICROPHONE' },
  ];
  t.others.people = [{ identity: 'sara', tracks }];
  await t.call('POST', `${host.path}/mute`, { source: 'screen', identity: 'sara' }, host.session);
  expect(t.others.muted.sort()).toEqual(['picture', 'sound']);
});

test('names have no invisible letters', async () => {
  const host = await t.newMeeting();
  const named = async (name: string) => (await t.call('POST', `${host.path}/join`, { name })).status;
  for (const empty of ['\u200B\u200B', '\u3164', '\u2800 \u202E', '\u200D']) expect(await named(empty)).toBe(400);
  await named('De\u200Bv \u202EPatel\u0007');
  const { body } = await t.call('GET', `${host.path}/waiting`, undefined, host.session);
  expect(body.at(-1).name).toBe('Dev Patel');
});
