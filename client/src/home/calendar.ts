// Ways to take a planned meeting to a calendar, and the text to send to people.
import type { Plan } from '../../../shared/types';
import { endsAt } from './agenda';

type Planned = { title: string; link: string; plan: Plan };

const NO_TITLE = 'MeetX meeting';

/** Makes a text from a time. It looks up the time zone every time, because a laptop travels while the page is open. */
export const timeText = (options: Intl.DateTimeFormatOptions) => (at: number) =>
  new Intl.DateTimeFormat(undefined, options).format(at);

const day = timeText({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const hour = timeText({ hour: 'numeric', minute: '2-digit' });
/** With the time zone, because the reader may live in another one. */
const lastHour = timeText({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

export function invitation({ title, link, plan }: { title: string; link: string; plan: Plan | null }) {
  const time = plan && `${day(plan.startsAt)}, ${hour(plan.startsAt)} to ${lastHour(endsAt(plan))}`;
  return [title || NO_TITLE, time, `Join from your browser: ${link}`].filter(Boolean).join('\n');
}

/** 1798700400000 becomes "20261231T070000Z". Calendars turn it into the local time of their owner. */
const utc = (time: number) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');

/** A file that every calendar program opens. The format is called iCalendar (RFC 5545). */
export function calendarFile({ title, link, plan }: Planned, now = Date.now()) {
  const text = (words: string) => words.replace(/[\\;,]/g, (sign) => `\\${sign}`).replace(/\r?\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MeetX//EN',
    'BEGIN:VEVENT',
    // The same meeting always gets the same ID, so a second file changes the event and does not add another one.
    `UID:${link.split('/').at(-1)}@meetx`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(plan.startsAt)}`,
    `DTEND:${utc(endsAt(plan))}`,
    `SUMMARY:${text(title || NO_TITLE)}`,
    `DESCRIPTION:${text(`Join from your browser: ${link}`)}`,
    `LOCATION:${text(link)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/** Opens Google Calendar with a new event that is already filled in. */
export function googleCalendarLink({ title, link, plan }: Planned) {
  const event = new URLSearchParams({
    action: 'TEMPLATE',
    text: title || NO_TITLE,
    dates: `${utc(plan.startsAt)}/${utc(endsAt(plan))}`,
    details: `Join from your browser: ${link}`,
    location: link,
  });
  return `https://calendar.google.com/calendar/render?${event}`;
}
