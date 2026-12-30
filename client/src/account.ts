// Who is signed in on this browser. The server decides that; this file only remembers its answer.
import { useSyncExternalStore } from 'react';
import type { Me } from '../../shared/types';
import * as api from './api';
import { forgetMeetings, forgetSessions, savedMeetings } from './storage';

type State =
  | { name: 'loading' }
  | { name: 'problem'; text: string }
  /** google: is "Continue with Google" set up on this server? */
  | { name: 'ready'; me: Me | null; google: boolean };

let state: State = { name: 'loading' };
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useAccount = () => useSyncExternalStore(subscribe, () => state);

/** The signed-in person, or null. */
export function useMe() {
  const account = useAccount();
  return account.name === 'ready' ? account.me : null;
}

export const isSignedIn = () => state.name === 'ready' && state.me !== null;

export async function loadAccount() {
  set({ name: 'loading' });
  try {
    const { me, google } = await api.getMe();
    if (me) await bringOldMeetings();
    set({ name: 'ready', me, google });
  } catch (problem) {
    set({ name: 'problem', text: (problem as Error).message });
  }
}

/** Another tab may have signed in, out, or in as somebody else. Asks again when this tab comes back to the front. */
export function watchAccount() {
  async function check() {
    const before = state;
    if (before.name !== 'ready' || document.visibilityState === 'hidden') return;
    try {
      const { me, google } = await api.getMe();
      // Something newer may have happened here while the server answered.
      if (state !== before) return;
      if (before.me && before.me.email !== me?.email) forgetSessions();
      set({ name: 'ready', me, google });
    } catch {
      // The next request that matters shows the problem.
    }
  }
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', check);
  };
}

/** Shows new details of the account, or null after signing out. */
export function setMe(me: Me | null) {
  if (state.name === 'ready') set({ ...state, me });
}

export async function enter(signingIn: Promise<Me>) {
  const me = await signingIn;
  await bringOldMeetings();
  setMe(me);
}

export async function signOut() {
  await api.signOut();
  signedOut();
}

/** Also after deleting the account, or when the server says that the login ended. */
export function signedOut() {
  forgetSessions();
  setMe(null);
}

/** Meetings from before this person had an account move from the browser to the account. */
async function bringOldMeetings() {
  const old = savedMeetings();
  if (old.length === 0) return;
  try {
    for (let i = 0; i < old.length; i += 100) {
      const some = old.slice(i, i + 100);
      await api.bringMeetings(some.map(({ code, hostKey, at }) => ({ code, hostKey, at })));
      forgetMeetings(some);
    }
  } catch (problem) {
    // They stay in the browser, so the next visit tries again.
    console.warn(problem);
  }
}

/** "next" is the meeting to open afterwards. */
export const googleAddress = (next = '') => `/api/google?next=${next}`;
