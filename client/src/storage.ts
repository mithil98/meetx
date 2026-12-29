// What this browser remembers. Nothing here is sent anywhere except the host key and session when you join.
import { useSyncExternalStore } from 'react';

export type Background = 'none' | 'blur-light' | 'blur-strong' | 'studio' | 'clay' | 'forest' | 'custom';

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
};

function load<T>(key: string, fallback: T, from: Storage = localStorage): T {
  try {
    return (JSON.parse(from.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

let prefs: Prefs = { ...DEFAULTS, ...load<Partial<Prefs>>('meetx.prefs', {}) };
// An uploaded picture is not kept after a refresh, so fall back to no background.
if (prefs.background === 'custom') prefs.background = 'none';
const listeners = new Set<() => void>();

export const getPrefs = () => prefs;

export function setPrefs(change: Partial<Prefs>) {
  prefs = { ...prefs, ...change };
  localStorage.setItem('meetx.prefs', JSON.stringify(prefs));
  for (const listener of listeners) listener();
}

export const usePrefs = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, getPrefs);

// Meetings shown on the Home page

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
  localStorage.setItem('meetx.meetings', JSON.stringify(list));
}

export function forgetMeeting(code: string) {
  localStorage.setItem('meetx.meetings', JSON.stringify(savedMeetings().filter((m) => m.code !== code)));
}

// The session belongs to one browser tab, so two tabs are two people.

export const getSession = (code: string) => load<string | undefined>(`meetx.session.${code}`, undefined, sessionStorage);
export const setSession = (code: string, session: string) =>
  sessionStorage.setItem(`meetx.session.${code}`, JSON.stringify(session));
