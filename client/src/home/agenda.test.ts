import { expect, test } from 'vitest';
import type { ListedMeeting } from '../../../shared/types';
import { makeAgenda } from './agenda';

const at = (day: number, hour: number) => new Date(2027, 0, day, hour).getTime();
const meeting = (code: string, change: Partial<ListedMeeting>): ListedMeeting => ({
  code, title: '', plan: null, usedAt: 0, host: true, people: 0, ...change,
});

test('meetings are sorted into now, coming days and recent', () => {
  const agenda = makeAgenda(
    [
      meeting('next-week', { plan: { startsAt: at(12, 9), minutes: 30 } }),
      meeting('evening', { plan: { startsAt: at(5, 18), minutes: 30 } }),
      meeting('afternoon', { plan: { startsAt: at(5, 15), minutes: 30 } }),
      meeting('running', { plan: { startsAt: at(5, 11), minutes: 90 } }),
      meeting('full', { people: 3, usedAt: at(1, 9) }),
      meeting('just-over', { plan: { startsAt: at(5, 11), minutes: 60 } }),
      meeting('last-week', { usedAt: at(1, 9) }),
    ],
    at(5, 12),
  );
  expect(agenda.now.map((m) => m.code)).toEqual(['full', 'running']);
  expect(agenda.coming.map(({ day, meetings }) => [day, meetings.map((m) => m.code)])).toEqual([
    [at(5, 0), ['afternoon', 'evening']],
    [at(12, 0), ['next-week']],
  ]);
  expect(agenda.recent.map((m) => m.code)).toEqual(['just-over', 'last-week']);
});
