import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const CODE = /[a-z]{3}-?[a-z]{4}-?[a-z]{3}/;

/** Finds a meeting code in a link, in "abc-defg-hij" or in "abcdefghij". */
export function findCode(text: string): string | undefined {
  const typed = text.trim().toLowerCase();
  const last = typed.split(/[?#]/)[0]!.replace(/\/+$/, '').split('/').at(-1)!;
  const letters = last.replace(/\s/g, '');
  if (letters.match(CODE)?.[0] !== letters) return undefined;
  const plain = letters.replace(/-/g, '');
  return `${plain.slice(0, 3)}-${plain.slice(3, 7)}-${plain.slice(7)}`;
}

export const meetingLink = (code: string) => `${location.origin}/${code}`;

export function go(path: string, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);
