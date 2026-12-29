// People who asked to join and wait for the host. Kept in memory only.
import { randomUUID } from 'node:crypto';
import type { WaitingPerson } from '../../shared/types.ts';

type Request = { name: string; answer?: 'admitted' | 'denied'; lastSeen: number };

const MAX_WAITING = 50;
/**
 * The waiting browser asks every 2 seconds, but Chrome slows a hidden tab down to once a minute.
 * A person who leaves normally says so. This is for browsers that crash or lose their connection.
 */
const GONE_AFTER = 2 * 60_000;
const byMeeting = new Map<string, Map<string, Request>>();

function requestsFor(code: string): Map<string, Request> {
  const requests = byMeeting.get(code) ?? new Map<string, Request>();
  for (const [id, request] of requests) if (Date.now() - request.lastSeen > GONE_AFTER) requests.delete(id);
  if (requests.size === 0) byMeeting.delete(code);
  return requests;
}

/** Returns the request id, or undefined if too many people are waiting. */
export function ask(code: string, name: string): string | undefined {
  const requests = requestsFor(code);
  if (requests.size >= MAX_WAITING) return undefined;
  const id = randomUUID();
  requests.set(id, { name, lastSeen: Date.now() });
  byMeeting.set(code, requests);
  return id;
}

/** Called each time the waiting browser asks for news. */
export function check(code: string, id: string): Request | undefined {
  const request = requestsFor(code).get(id);
  if (request) request.lastSeen = Date.now();
  return request;
}

export const forget = (code: string, id: string) => requestsFor(code).delete(id);

export const waitingList = (code: string): WaitingPerson[] =>
  [...requestsFor(code)].filter(([, r]) => !r.answer).map(([id, r]) => ({ id, name: r.name }));

export function answer(code: string, ids: string[], admit: boolean): void {
  const requests = requestsFor(code);
  for (const id of ids) {
    const request = requests.get(id);
    if (request && !request.answer) request.answer = admit ? 'admitted' : 'denied';
  }
}
