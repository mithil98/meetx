import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

// Stands in for the LiveKit video server. The gates make its answers wait, to test two actions at the same time.
const fake = vi.hoisted(() => ({ people: [] as string[], listGate: Promise.resolve(), createGate: Promise.resolve(), metadata: '' }));
vi.mock('livekit-server-sdk', async (original) => ({
  ...(await original<typeof import('livekit-server-sdk')>()),
  RoomServiceClient: class {
    createRoom = () => fake.createGate;
    listRooms = async () => [{}];
    listParticipants = async () => {
      await fake.listGate;
      return fake.people.map((identity) => ({ identity, tracks: [], attributes: {} }));
    };
    updateRoomMetadata = async (_code: string, metadata: string) => void (fake.metadata = metadata);
    updateParticipant = async () => {};
    removeParticipant = async () => {};
  },
}));

let address = '';
beforeAll(async () => {
  Object.assign(process.env, {
    LIVEKIT_API_KEY: 'key',
    LIVEKIT_API_SECRET: 'secret',
    LIVEKIT_URL: 'ws://localhost:1',
    DATA_FOLDER: mkdtempSync(join(tmpdir(), 'meetx-test-')),
  });
  const { app } = await import('./app.ts');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/meetings`;
  return () => void server.close();
});
afterEach(() => void vi.useRealTimers());

async function call(method: string, path: string, body?: unknown, session = '') {
  const answer = await fetch(address + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return answer.status === 204 ? undefined : answer.json();
}

async function newMeeting() {
  const { code, hostKey } = await call('POST', '');
  const host = await call('POST', `/${code}/join`, { name: 'Priya', hostKey });
  return { path: `/${code}`, host };
}

/** Holds one kind of answer of the video server until the returned function is called. */
function hold(gate: 'listGate' | 'createGate') {
  let open = () => {};
  fake[gate] = new Promise((done) => (open = done));
  return open;
}
const moment = () => new Promise((done) => setTimeout(done, 50));

test('removing a person is not undone by another host action at the same time', async () => {
  const { path, host } = await newMeeting();
  await call('PATCH', path, { settings: { access: 'open' } }, host.session);
  const sara = await call('POST', `${path}/join`, { name: 'Sara' });
  const dev = await call('POST', `${path}/join`, { name: 'Dev' });
  fake.people = [host.identity, sara.identity, dev.identity];

  const open = hold('listGate');
  const makeHost = call('PUT', `${path}/people/${sara.identity}/host`, { host: true }, host.session);
  await moment();
  await call('DELETE', `${path}/people/${dev.identity}`, undefined, host.session);
  open();
  await makeHost;

  const again = call('POST', `${path}/join`, { name: 'Dev', session: dev.session });
  expect((await again).status).toBe('waiting');
});

test('somebody who joins does not bring back old settings', async () => {
  const { path, host } = await newMeeting();
  fake.people = [host.identity];
  const open = hold('createGate');
  const joining = call('POST', `${path}/join`, { name: 'Priya', session: host.session });
  await moment();
  await call('PATCH', path, { settings: { allowChat: false } }, host.session);
  open();
  await joining;
  expect(JSON.parse(fake.metadata).settings.allowChat).toBe(false);
});

test('a waiting person may be silent for a minute, because browsers slow down hidden tabs', async () => {
  const { path, host } = await newMeeting();
  const { requestId } = await call('POST', `${path}/join`, { name: 'Arjun' });
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 70_000 });
  expect((await call('GET', `${path}/requests/${requestId}`)).status).toBe('waiting');

  // Somebody who really left disappears after a while.
  vi.setSystemTime(Date.now() + 5 * 60_000);
  expect(await call('GET', `${path}/waiting`, undefined, host.session)).toEqual([]);
});

test('an unknown request is not a "no" from the host, and a person can stop waiting', async () => {
  const { path, host } = await newMeeting();
  expect((await call('GET', `${path}/requests/unknown`)).status).toBe('expired');

  const { requestId } = await call('POST', `${path}/join`, { name: 'Arjun' });
  await call('DELETE', `${path}/requests/${requestId}`);
  expect(await call('GET', `${path}/waiting`, undefined, host.session)).toEqual([]);

  const second = await call('POST', `${path}/join`, { name: 'Arjun' });
  await call('POST', `${path}/waiting`, { ids: [second.requestId], admit: false }, host.session);
  expect((await call('GET', `${path}/requests/${second.requestId}`)).status).toBe('denied');
});
