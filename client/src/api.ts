import type { JoinAnswer, MeetingSummary, MuteSource, RequestAnswer, Settings, WaitingPerson } from '../../shared/types';

async function call<T>(method: string, path: string, body?: unknown, session?: string): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api/meetings${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(session && { Authorization: `Bearer ${session}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach MeetX. Check your internet connection.');
  }
  if (answer.status === 204) return undefined as T;
  const data = await answer.json().catch(() => ({ error: 'MeetX is not answering. Try again in a moment.' }));
  if (!answer.ok) throw new ApiError(data.error, answer.status);
  return data as T;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const createMeeting = () => call<{ code: string; hostKey: string }>('POST', '');
export const getMeeting = (code: string) => call<MeetingSummary>('GET', `/${code}`);
export const join = (code: string, who: { name: string; hostKey?: string; session?: string }) =>
  call<JoinAnswer>('POST', `/${code}/join`, who);
export const checkRequest = (code: string, id: string) => call<RequestAnswer>('GET', `/${code}/requests/${id}`);
/** "keepalive" lets this finish while the page closes. */
export const stopWaiting = (code: string, id: string) =>
  void fetch(`/api/meetings/${code}/requests/${id}`, { method: 'DELETE', keepalive: true }).catch(() => {});

/** Actions for hosts. The server checks the session every time. */
export const hostApi = (code: string, session: string) => ({
  waiting: () => call<WaitingPerson[]>('GET', `/${code}/waiting`, undefined, session),
  answer: (ids: string[], admit: boolean) =>
    call<WaitingPerson[]>('POST', `/${code}/waiting`, { ids, admit }, session),
  change: (change: { title?: string; settings?: Partial<Settings> }) =>
    call<void>('PATCH', `/${code}`, change, session),
  mute: (source: MuteSource, identity?: string) => call<void>('POST', `/${code}/mute`, { source, identity }, session),
  lowerHands: (identity?: string) => call<void>('POST', `/${code}/lower-hands`, { identity }, session),
  setHost: (identity: string, host: boolean) =>
    call<void>('PUT', `/${code}/people/${identity}/host`, { host }, session),
  setSigns: (identity: string, allowed: boolean) =>
    call<void>('PUT', `/${code}/people/${identity}/signs`, { allowed }, session),
  remove: (identity: string) => call<void>('DELETE', `/${code}/people/${identity}`, undefined, session),
  end: () => call<void>('POST', `/${code}/end`, undefined, session),
});
export type HostApi = ReturnType<typeof hostApi>;
