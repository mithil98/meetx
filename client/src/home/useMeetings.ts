import { useCallback, useEffect, useRef, useState } from 'react';
import type { ListedMeeting } from '../../../shared/types';
import { signedOut } from '../account';
import * as api from '../api';

const CHECK_EVERY = 15_000;

/** My meetings, with the number of people who are in each call right now. */
export function useMeetings() {
  const [meetings, setMeetings] = useState<ListedMeeting[]>();
  const [error, setError] = useState('');

  const asked = useRef(0);

  const refresh = useCallback(async () => {
    const question = ++asked.current;
    try {
      const list = await api.myMeetings();
      // A slow old answer must not bring back a meeting that was deleted since.
      if (question !== asked.current) return;
      setMeetings(list);
      setError('');
    } catch (problem) {
      if (question !== asked.current) return;
      // Signed out in another tab, or the login ended.
      if (problem instanceof api.ApiError && problem.status === 401) signedOut();
      else setError((problem as Error).message);
    }
  }, []);

  useEffect(() => {
    const check = () => document.visibilityState === 'visible' && void refresh();
    check();
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh]);

  return { meetings, error, refresh };
}

/** The current time, in whole minutes. */
export function useMinute() {
  const minute = () => Math.floor(Date.now() / 60_000) * 60_000;
  const [now, setNow] = useState(minute);
  useEffect(() => {
    const timer = setInterval(() => setNow(minute()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
