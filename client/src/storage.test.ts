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
