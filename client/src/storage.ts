// What this browser remembers. Only meetings are sent to our server: when you join one, and when you sign in.
import { useSyncExternalStore } from 'react';

export type Background = 'none' | 'blur-light' | 'blur-strong' | 'studio' | 'clay' | 'forest' | 'custom';

export type Look = 'auto' | 'light' | 'dark';

export type Prefs = {
  name: string;
  micOn: boolean;
  cameraOn: boolean;
  /** Empty means "use the system default". */
  micId: string;
  cameraId: string;
  speakerId: string;
  noiseSuppression: boolean;
  mirror: boolean;
  background: Background;
  sounds: boolean;
  captionLanguage: string;
  look: Look;
  /** May the browser turn this person's speech into captions? Undefined means not asked yet. */
  speechAllowed?: boolean;
};

const DEFAULTS: Prefs = {
  name: '',
  micOn: true,
  cameraOn: true,
  micId: '',
  cameraId: '',
  speakerId: '',
  noiseSuppression: true,
  mirror: true,
  background: 'none',
  sounds: true,
  captionLanguage: navigator.language || 'en-IN',
  look: 'auto',
};

// Some people block storage in their browser. Then even reading "localStorage" fails, so it happens inside "try".
const forBrowser = () => localStorage;
const forTab = () => sessionStorage;

function load<T>(key: string, fallback: T, from = forBrowser): T {
  try {
    return (JSON.parse(from().getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown, to = forBrowser) {
  try {
    to().setItem(key, JSON.stringify(value));
  } catch {
    // Blocked or full. MeetX still works, and only forgets this after the page closes.
  }
}

let prefs: Prefs = { ...DEFAULTS, ...load<Partial<Prefs>>('meetx.prefs', {}) };
// An uploaded picture is not kept after a refresh, so fall back to no background.
if (prefs.background === 'custom') prefs.background = 'none';
const listeners = new Set<() => void>();

export const getPrefs = () => prefs;

export function setPrefs(change: Partial<Prefs>) {
  prefs = { ...prefs, ...change };
  save('meetx.prefs', prefs);
  if (change.look) showLook();
  for (const listener of listeners) listener();
}

/** Every colour uses light-dark(), so this one line changes the whole app. Calls are always dark. */
export function showLook() {
  document.documentElement.style.colorScheme = prefs.look === 'auto' ? '' : prefs.look;
}

export const usePrefs = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, getPrefs);

// Meetings of people who are not signed in. Signing in moves them to the account, see account.ts.

export type SavedMeeting = { code: string; title: string; at: number; hostKey?: string };
/** Only for meetings of other people. Without its host key, nobody can host a meeting again. */
const MAX_SAVED = 20;

export const savedMeetings = () => load<SavedMeeting[]>('meetx.meetings', []);

export function saveMeeting(meeting: Omit<SavedMeeting, 'at'>) {
  const others = savedMeetings();
  const old = others.find((m) => m.code === meeting.code);
  const next = { ...old, ...meeting, at: Date.now() };
  let guestOf = 0;
  const list = [next, ...others.filter((m) => m !== old)].filter((m) => m.hostKey || ++guestOf <= MAX_SAVED);
  save('meetx.meetings', list);
}

/** Forgets only these meetings. Another tab may have saved a new one in the meantime. */
export function forgetMeetings(gone: SavedMeeting[]) {
  const isGone = (m: SavedMeeting) => gone.some((other) => other.code === m.code && other.at === m.at);
  save('meetx.meetings', savedMeetings().filter((m) => !isGone(m)));
}

// The session belongs to one browser tab, so two tabs are two people.

export const getSession = (code: string) => load<string | undefined>(`meetx.session.${code}`, undefined, forTab);
export const setSession = (code: string, session: string) => save(`meetx.session.${code}`, session, forTab);
/** Otherwise the next person on this computer could go back into a call as the host. */
export function forgetSessions() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith('meetx.session.')) sessionStorage.removeItem(key);
  } catch {
    // Storage is blocked, so there is nothing to forget.
  }
}
