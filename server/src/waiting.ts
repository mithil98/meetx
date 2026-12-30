// People who asked to join and wait for the host. Kept in memory only.
import { randomUUID } from 'node:crypto';
import type { WaitingPerson } from '../../shared/types.ts';

type Request = {
  name: string;
  signedIn: boolean;
  /** The internet address, so that one visitor cannot take all places. */
  visitor: string;
  answer?: 'admitted' | 'denied';
  lastSeen: number;
};

const MAX_WAITING = 50;
/**
 * The waiting browser asks every 2 seconds, but Chrome slows a hidden tab down to once a minute.
 * A person who leaves normally says so. This is for browsers that crash or lose their connection.
 */
const GONE_AFTER = 2 * 60_000;

export class WaitingRoom {
  /** The requests of each meeting, oldest first. */
  #meetings = new Map<string, Map<string, Request>>();

  /** How many meetings have somebody waiting. For the tests. */
  get size(): number {
    return this.#meetings.size;
  }

  /** The requests of one meeting, without the people who are gone. */
  #requests(code: string): Map<string, Request> {
    const requests = this.#meetings.get(code) ?? new Map<string, Request>();
    for (const [id, request] of requests) if (Date.now() - request.lastSeen > GONE_AFTER) requests.delete(id);
    if (requests.size === 0) this.#meetings.delete(code);
    return requests;
  }

  /** Returns the request id, or undefined if too many people are waiting. */
  ask(code: string, person: Pick<Request, 'name' | 'signedIn' | 'visitor'>, maxForVisitor: number): string | undefined {
    // Otherwise requests for meetings that nobody opens again would stay in memory.
    for (const meeting of this.#meetings.keys()) this.#requests(meeting);
    const requests = this.#requests(code);
    const mine = [...requests.values()].filter((request) => request.visitor === person.visitor);
    if (requests.size >= MAX_WAITING || mine.length >= maxForVisitor) return undefined;
    const id = randomUUID();
    requests.set(id, { ...person, lastSeen: Date.now() });
    this.#meetings.set(code, requests);
    return id;
  }

  /** Called each time the waiting browser asks for news. */
  check(code: string, id: string): Request | undefined {
    const request = this.#requests(code).get(id);
    if (request) request.lastSeen = Date.now();
    return request;
  }

  forget(code: string, id: string): void {
    this.#requests(code).delete(id);
  }

  list(code: string): WaitingPerson[] {
    const open = [...this.#requests(code)].filter(([, request]) => !request.answer);
    return open.map(([id, { name, signedIn }]) => ({ id, name, signedIn }));
  }

  /** Answers these people, unless they already have an answer. */
  answer(code: string, ids: string[], admit: boolean): void {
    const requests = this.#requests(code);
    for (const id of ids) {
      const request = requests.get(id);
      if (request) request.answer ??= admit ? 'admitted' : 'denied';
    }
  }
}
