// Checks and cleans what people type.
import { z } from 'zod';
import { notValid, Refused } from './errors.ts';

/** Letters that nobody can see, or that turn the text around. With them, a name could look empty. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u2800\u3164\uFFA0]/gu;
/** Two invisible letters that must stay. Malayalam, Persian and some emoji are spelled with them. */
const JOINERS = '\u200C\u200D';
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

export function cleanText(text: string): string {
  const clean = text
    .replace(/[\t\r\n]/g, ' ')
    .replace(INVISIBLE, (letter) => (JOINERS.includes(letter) ? letter : ''))
    .trim();
  return VISIBLE.test(clean) ? clean : '';
}

/** Counts an emoji as one letter. */
const lengthOf = (text: string) => [...text].length;

export function cleanName(text: string): string {
  const name = cleanText(text);
  if (!name) throw new Refused(400, 'Enter your name.');
  if (lengthOf(name) > 60) throw notValid();
  return name;
}

/** The title of a meeting. It may be empty. */
export function cleanTitle(text: string): string {
  const title = cleanText(text);
  if (lengthOf(title) > 80) throw notValid();
  return title;
}

/** Upper and lower case letters are the same person. */
export function cleanEmail(text: string): string {
  const email = text.trim().toLowerCase();
  // Something, one @, and a website name with a dot in it.
  const good = email.length <= 254 && cleanText(email) === email && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
  if (!good) throw new Refused(400, 'Enter a full email address, such as name@example.com.');
  return email;
}

const DAY = 24 * 60 * 60 * 1000;

/** When a meeting takes place. */
export const PlanBody = z.object({ startsAt: z.int().min(0), minutes: z.int().min(5).max(24 * 60) });

/** Nobody plans further ahead than a year, but a wrong year is an easy mistake. */
export function checkPlan(plan: { startsAt: number } | null): void {
  if (plan && plan.startsAt > Date.now() + 366 * DAY) throw new Refused(400, 'Choose a date within the next year.');
}
