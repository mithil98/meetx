import { expect, test, vi } from 'vitest';

test('a host key is never pushed out by newer meetings', async () => {
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, text: string) => items.set(key, text) });
  const { savedMeetings, saveMeeting } = await import('./storage');

  saveMeeting({ code: 'mine', title: '', hostKey: 'secret' });
  for (let i = 0; i < 30; i++) saveMeeting({ code: `other-${i}`, title: '' });

  const saved = savedMeetings();
  expect(saved.find((m) => m.code === 'mine')?.hostKey).toBe('secret');
  expect(saved.filter((m) => !m.hostKey)).toHaveLength(20);
  expect(saved[0]?.code).toBe('other-29');
});

test('only the meetings that moved to the account are forgotten', async () => {
  const { forgetMeetings, savedMeetings, saveMeeting } = await import('./storage');
  const moved = savedMeetings();
  saveMeeting({ code: 'new', title: '' }); // For example from another tab.
  forgetMeetings(moved);
  expect(savedMeetings().map((m) => m.code)).toEqual(['new']);
});

test('MeetX also starts when the browser blocks storage', async () => {
  const blocked = () => {
    throw new Error('SecurityError');
  };
  vi.resetModules();
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { get: blocked, configurable: true });
  }
  vi.stubGlobal('document', { documentElement: { style: {} } });
  const { forgetSessions, getPrefs, getSession, setPrefs, setSession } = await import('./storage');
  setPrefs({ name: 'Priya' });
  setSession('abc', 'pass');
  forgetSessions();
  expect([getPrefs().name, getSession('abc')]).toEqual(['Priya', undefined]);
});
