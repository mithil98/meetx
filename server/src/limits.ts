// Keeps one visitor from using up what belongs to everybody.
import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Config } from './config.ts';
import { Refused } from './errors.ts';

/** Where a request comes from. A home gets many addresses of the long kind (IPv6), and those count as one visitor. */
export const visitorOf = (request: Request) => ipKeyGenerator(request.ip ?? 'unknown');

export function visitorLimits({ proxies }: Config) {
  // On one computer all visitors have the same address and share one limit, so it must be larger there.
  // A school or office also shares one address on the internet. The numbers leave room for that.
  const share = proxies > 0 ? 1 : 20;
  const limit = (count: number, minutes: number, error: string) =>
    rateLimit({
      limit: count * share,
      windowMs: minutes * 60_000,
      message: { error },
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });
  return {
    requests: limit(2000, 1, 'Too many requests from your network. Wait a minute, then try again.'),
    signUps: limit(40, 60, 'Too many new accounts from your network. Try again in an hour.'),
    signIns: limit(100, 15, 'Too many people signed in from your network. Wait 15 minutes, then try again.'),
    newMeetings: limit(60, 60, 'Too many new meetings from your network. Try again in an hour.'),
    waitingPlaces: proxies > 0 ? 25 : 50,
  };
}

const MAX_TRIES = 10;
const TRIES_COUNT_FOR = 15 * 60_000;

/** Counts recent wrong passwords. */
export class Tries {
  /** When each try was made. */
  #tries = new Map<string, number[]>();

  /** Counts one try before the password is checked, so many tries at the same moment do not help. */
  start(who: string): void {
    const after = Date.now() - TRIES_COUNT_FOR;
    for (const [other, tries] of this.#tries) {
      const recent = tries.filter((at) => at > after);
      if (recent.length > 0) this.#tries.set(other, recent);
      else this.#tries.delete(other);
    }
    const mine = this.#tries.get(who) ?? [];
    if (mine.length >= MAX_TRIES) throw new Refused(429, 'Too many wrong passwords. Wait 15 minutes, then try again.');
    this.#tries.set(who, [...mine, Date.now()]);
  }

  wasRight(who: string): void {
    this.#tries.delete(who);
  }
}
