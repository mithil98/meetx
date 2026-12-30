// On the internet, a web server in front of MeetX tells us the address of each visitor.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { PASSWORD, startTest, type Test } from './testing.ts';

let t: Test;
beforeEach(async () => void (t = await startTest({ proxies: 1 })));
afterEach(() => t.stop());

const from = (address: string) => ({ 'X-Forwarded-For': address });
const [OWNER, STRANGER] = [from('203.0.113.1'), from('203.0.113.2')];

test('one visitor cannot fill the waiting room', async () => {
  const host = await t.newMeeting();
  const ask = async (visitor: Record<string, string>) =>
    (await t.send('POST', `/api/meetings${host.path}/join`, { name: 'Dev' }, visitor)).status;
  for (let i = 0; i < 25; i++) expect(await ask(STRANGER)).toBe(200);
  expect(await ask(STRANGER)).toBe(429);
  // An address that the visitor made up stands before the real one, and does not count.
  expect(await ask(from('198.51.100.7, 203.0.113.2'))).toBe(429);
  expect(await ask(OWNER)).toBe(200);
});

test('a stranger cannot use up the password tries of the owner', async () => {
  await t.signUp('Priya', 'priya@example.com');
  for (let i = 0; i < 10; i++) await t.signIn('priya@example.com', 'wrong password', STRANGER);
  expect((await t.signIn('priya@example.com', PASSWORD, STRANGER)).status).toBe(429);
  expect((await t.signIn('priya@example.com', PASSWORD, OWNER)).status).toBe(200);
});

test('one visitor cannot make accounts without an end, also not with many addresses of one home', async () => {
  const signUp = async (visitor: Record<string, string>) => {
    const body = { name: 'A', email: 'not an address', password: PASSWORD };
    return (await t.send('POST', '/api/signup', body, visitor)).status;
  };
  for (let i = 0; i < 40; i++) expect(await signUp(from(`2001:db8:1:1::${i + 1}`))).toBe(400);
  const refused = await t.send('POST', '/api/signup', {}, from('2001:db8:1:1::ffff'));
  expect([refused.status, refused.body.error]).toEqual([
    429,
    'Too many new accounts from your network. Try again in an hour.',
  ]);
  expect(await signUp(from('2001:db8:2:2::1'))).toBe(400);
});

test('waiting requests of forgotten meetings do not stay in memory', async () => {
  const { waiting } = t.server;
  const person = { name: 'Dev', signedIn: false, visitor: 'a' };
  const id = waiting.ask('old-meet-ing', person, 1)!;
  expect(waiting.ask('old-meet-ing', person, 1)).toBeUndefined();
  waiting.check('old-meet-ing', id)!.lastSeen -= 3 * 60_000;
  waiting.ask('new-meet-ing', person, 1);
  expect(waiting.size).toBe(1);
});

test('every answer has the security headers', async () => {
  for (const path of ['/api/me', '/api/unknown']) {
    const { headers } = await t.send('GET', path);
    expect(headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(headers.get('content-security-policy')).toContain(t.server.config.livekitUrl);
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('referrer-policy')).toBe('same-origin');
    expect(headers.get('cache-control')).toBe('no-store');
    expect(headers.has('x-powered-by')).toBe(false);
  }
});
