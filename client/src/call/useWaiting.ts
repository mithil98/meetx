import { useEffect, useRef, useState } from 'react';
import type { WaitingPerson } from '../../../shared/types';
import type { HostApi } from '../api';
import { chime } from '../media/chime';
import { hideToast, showToast } from '../ui/toasts';

const CHECK_EVERY = 3000;

/** Hosts see who is waiting to be let in. */
export function useWaiting(isHost: boolean, host: HostApi, openPeople: () => void) {
  const [waiting, setWaiting] = useState<WaitingPerson[]>([]);
  const known = useRef(new Set<string>());

  async function answer(ids: string[], admit: boolean) {
    hideToast('waiting');
    try {
      setWaiting(await host.answer(ids, admit));
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  // ponytail: asks every 3 seconds. Push messages would be better with thousands of meetings.
  useEffect(() => {
    if (!isHost) return setWaiting([]);
    let stopped = false;
    async function check() {
      const list = await host.waiting().catch(() => undefined);
      if (stopped || !list) return;
      setWaiting(list);
      const fresh = list.filter((person) => !known.current.has(person.id));
      known.current = new Set(list.map((person) => person.id));
      if (list.length === 0) hideToast('waiting');
      if (fresh.length === 0) return;
      chime('knock');
      const one = list.length === 1 ? list[0]! : undefined;
      showToast(one ? `${one.name} wants to join` : `${list.length} people want to join`, {
        id: 'waiting',
        seconds: 0,
        actions: [
          { label: one ? 'Admit' : 'Admit all', run: () => void answer(list.map((p) => p.id), true) },
          { label: 'View', run: openPeople },
        ],
      });
    }
    void check();
    const timer = setInterval(check, CHECK_EVERY);
    return () => {
      stopped = true;
      clearInterval(timer);
      hideToast('waiting');
    };
  }, [isHost, host]);

  return { waiting, answer };
}
