// Meetings and accounts are kept in one small SQLite file, so everything still works after a restart.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Me, Plan, Settings } from '../../shared/types.ts';
import { notSignedIn, Refused } from './errors.ts';

/** One meeting, as it is stored in the database. */
export type Meeting = {
  code: string;
  title: string;
  /** The account that made this meeting. It is host on every device. */
  owner: string | null;
  /** Meetings from before accounts existed have a key instead of an owner. It is empty for new meetings. */
  hostKeyHash: string;
  plan: Plan | null;
  settings: Settings;
  /** How many calls of this meeting were ended by a host. Each pass contains this number, so old passes stop working. */
  call: number;
  /** Identities of the hosts and the people who were removed. An identity is one person in one browser tab. */
  hosts: string[];
  removed: string[];
  removedAccounts: string[];
  /** People whose sign language captions a host turned off. */
  signsOff: string[];
};

const SETTINGS: Settings = {
  access: 'ask',
  allowMic: true,
  allowCamera: true,
  allowScreen: true,
  allowChat: true,
  allowReactions: true,
  allowSigns: true,
  showSigns: true,
};

/** Also fills in what did not exist yet when an old meeting was saved. */
export const newMeeting = (known: Pick<Meeting, 'code'> & Partial<Meeting>): Meeting => ({
  title: '',
  owner: null,
  hostKeyHash: '',
  plan: null,
  call: 0,
  hosts: [],
  removed: [],
  removedAccounts: [],
  signsOff: [],
  ...known,
  settings: { ...SETTINGS, ...known.settings },
});

/** Every pass stops working. The lists are about people with those passes, so they start again too. */
export function startNewCall(meeting: Meeting): void {
  meeting.call += 1;
  meeting.hosts = [];
  meeting.removed = [];
  meeting.removedAccounts = [];
  meeting.signsOff = [];
}

/** Somebody with an account, as it is stored. It holds secrets, so the browser gets `Me` instead. */
export type Account = {
  id: string;
  email: string;
  name: string;
  /** Null for people who only use Google. */
  passwordHash: string | null;
  /** Google's own number for this person. It never changes, but an email address can. */
  googleId: string | null;
  picture: string | null;
};

export const toMe = ({ email, name, picture, passwordHash, googleId }: Account): Me => ({
  email,
  name,
  picture,
  hasPassword: passwordHash !== null,
  hasGoogle: googleId !== null,
});

const DAY = 24 * 60 * 60 * 1000;
const KEEP_MEETINGS = 90 * DAY;
export const KEEP_LOGINS = 30 * DAY;
const MAX_LISTED = 200;

/**
 * logins: the browsers where an account is signed in.
 * visits: which meetings are in whose list. They disappear together with their account or meeting.
 */
const TABLES = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS meetings (code TEXT PRIMARY KEY, data TEXT NOT NULL, used_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT,
    google_id TEXT UNIQUE,
    picture TEXT
  );
  CREATE TABLE IF NOT EXISTS logins (
    key_hash TEXT PRIMARY KEY,
    account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
    ends_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS visits (
    account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
    code TEXT NOT NULL REFERENCES meetings ON DELETE CASCADE,
    used_at INTEGER NOT NULL,
    PRIMARY KEY (account, code)
  );
`;

const ACCOUNT =
  'SELECT id, email, name, password_hash AS passwordHash, google_id AS googleId, picture FROM accounts';

/**
 * All functions finish before Node.js does anything else, because none of them waits.
 * So two requests cannot change the same meeting at the same moment.
 */
export class Store {
  #db: DatabaseSync;

  constructor(folder: string) {
    mkdirSync(folder, { recursive: true });
    this.#db = new DatabaseSync(join(folder, 'meetx.db'));
    this.#db.exec(TABLES);
    this.#run('DELETE FROM meetings WHERE used_at < ?', Date.now() - KEEP_MEETINGS);
    this.#run('DELETE FROM logins WHERE ends_at < ?', Date.now());
  }

  close(): void {
    this.#db.close();
  }

  /** Returns how many rows changed. */
  #run(sql: string, ...values: (string | number | null)[]): number {
    return Number(this.#db.prepare(sql).run(...values).changes);
  }

  /** Does several changes in one step: all of them, or none if something goes wrong halfway. */
  inOneStep<T>(work: () => T): T {
    if (this.#db.isTransaction) return work();
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.#db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.#db.isTransaction) this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  // Meetings

  find(code: string): Meeting {
    const row = this.#db.prepare('SELECT data FROM meetings WHERE code = ?').get(code);
    if (!row) throw new Refused(404, 'No meeting has this code. Check the link and try again.');
    return newMeeting(JSON.parse(row.data as string));
  }

  save(meeting: Meeting): void {
    // A planned meeting must still exist on its day, so its time counts as the last use.
    const usedAt = Math.max(Date.now(), meeting.plan?.startsAt ?? 0);
    // Not "INSERT OR REPLACE": that deletes the old row first, and then the meeting disappears from every list.
    this.#run(
      `INSERT INTO meetings VALUES (?, ?, ?)
       ON CONFLICT DO UPDATE SET data = excluded.data, used_at = excluded.used_at`,
      meeting.code,
      JSON.stringify(meeting),
      usedAt,
    );
  }

  /** Reads a meeting, changes it and saves it. Nothing is saved when `edit` refuses. */
  change<T>(code: string, edit: (meeting: Meeting) => T): T {
    const meeting = this.find(code);
    const result = edit(meeting);
    this.save(meeting);
    return result;
  }

  delete(code: string): void {
    this.#run('DELETE FROM meetings WHERE code = ?', code);
  }

  /** Puts a meeting in somebody's list, or moves it up. */
  visit(account: string, code: string, at: number): void {
    this.#run(
      'INSERT INTO visits VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET used_at = max(used_at, excluded.used_at)',
      account,
      code,
      at,
    );
  }

  forgetVisit(account: string, code: string): void {
    this.#run('DELETE FROM visits WHERE account = ? AND code = ?', account, code);
  }

  /** The newest meetings of one account, and when this person used them. */
  list(account: string): { meeting: Meeting; usedAt: number }[] {
    const rows = this.#db
      .prepare(
        `SELECT data, visits.used_at AS usedAt FROM visits JOIN meetings USING (code) WHERE account = ?
         ORDER BY max(visits.used_at, ifnull(data ->> '$.plan.startsAt', 0)) DESC LIMIT ?`,
      )
      .all(account, MAX_LISTED);
    return rows.map((row) => ({ meeting: newMeeting(JSON.parse(row.data as string)), usedAt: Number(row.usedAt) }));
  }

  /** The meetings that this account made. */
  owned(account: string): Meeting[] {
    const rows = this.#db.prepare("SELECT data FROM meetings WHERE data ->> '$.owner' = ?").all(account);
    return rows.map((row) => newMeeting(JSON.parse(row.data as string)));
  }

  // Accounts

  accountByEmail(email: string): Account | undefined {
    return this.#db.prepare(`${ACCOUNT} WHERE email = ?`).get(email) as Account | undefined;
  }

  accountByGoogleId(id: string): Account | undefined {
    return this.#db.prepare(`${ACCOUNT} WHERE google_id = ?`).get(id) as Account | undefined;
  }

  /** The account that is signed in with this key. */
  accountByLogin(keyHash: string): Account | undefined {
    const sql = `${ACCOUNT} WHERE id = (SELECT account FROM logins WHERE key_hash = ? AND ends_at > ?)`;
    return this.#db.prepare(sql).get(keyHash, Date.now()) as Account | undefined;
  }

  /** Returns false if another account already has this email address or Google account. */
  addAccount({ id, email, name, passwordHash, googleId, picture }: Account): boolean {
    const sql = 'INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING';
    return this.#run(sql, id, email, name, passwordHash, googleId, picture) === 1;
  }

  /**
   * Reads an account, changes it and saves it. The email address never changes.
   * A new password or Google account signs out every browser, except the one with this login.
   */
  changeAccount(id: string, keepLogin: string, edit: (account: Account) => void): Account {
    return this.inOneStep(() => {
      const old = this.#db.prepare(`${ACCOUNT} WHERE id = ?`).get(id) as Account | undefined;
      if (!old) throw notSignedIn();
      const account = { ...old };
      edit(account);
      const { name, passwordHash, googleId, picture } = account;
      const sql = 'UPDATE accounts SET name = ?, password_hash = ?, google_id = ?, picture = ? WHERE id = ?';
      this.#run(sql, name, passwordHash, googleId, picture, id);
      if (passwordHash !== old.passwordHash || googleId !== old.googleId) {
        this.#run('DELETE FROM logins WHERE account = ? AND key_hash <> ?', id, keepLogin);
      }
      return account;
    });
  }

  /** Deletes an account, its logins, its list and the meetings it made. */
  deleteAccount(id: string): void {
    this.inOneStep(() => {
      this.#run("DELETE FROM meetings WHERE data ->> '$.owner' = ?", id);
      this.#run('DELETE FROM accounts WHERE id = ?', id);
    });
  }

  /**
   * Returns false if the password changed after `account` was read. Checking a password takes a moment, and an old
   * password must not open a new login in that time.
   */
  addLogin(keyHash: string, account: Account): boolean {
    const sql = 'INSERT INTO logins SELECT ?, id, ? FROM accounts WHERE id = ? AND password_hash IS ?';
    return this.#run(sql, keyHash, Date.now() + KEEP_LOGINS, account.id, account.passwordHash) === 1;
  }

  /** Did somebody sign in with this key in the last few minutes? */
  isNewLogin(keyHash: string, minutes: number): boolean {
    const after = Date.now() + KEEP_LOGINS - minutes * 60_000;
    return this.#db.prepare('SELECT 1 FROM logins WHERE key_hash = ? AND ends_at > ?').get(keyHash, after) !== undefined;
  }

  endLogin(keyHash: string): void {
    this.#run('DELETE FROM logins WHERE key_hash = ?', keyHash);
  }
}
