import { expect, test } from 'vitest';
import { calendarFile, googleCalendarLink } from './calendar';

const meeting = {
  title: 'Demo, part 2; final',
  link: 'https://meet.example/abc-defg-hij',
  plan: { startsAt: Date.UTC(2027, 0, 5, 9, 30), minutes: 45 },
};

test('a calendar file has the right times and escapes special signs', () => {
  const lines = calendarFile(meeting, Date.UTC(2027, 0, 1)).split('\r\n');
  expect(lines).toContain('DTSTART:20270105T093000Z');
  expect(lines).toContain('DTEND:20270105T101500Z');
  expect(lines).toContain('SUMMARY:Demo\\, part 2\\; final');
  expect(lines).toContain('UID:abc-defg-hij@meetx');
});

test('Google Calendar opens with the event filled in', () => {
  const event = new URL(googleCalendarLink(meeting)).searchParams;
  expect(event.get('dates')).toBe('20270105T093000Z/20270105T101500Z');
  expect(event.get('text')).toBe(meeting.title);
  expect(event.get('location')).toBe(meeting.link);
});
