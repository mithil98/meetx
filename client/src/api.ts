import type {
  JoinAnswer,
  ListedMeeting,
  Me,
  MeetingSummary,
  MuteSource,
  MyStatus,
  Plan,
  RequestAnswer,
  Settings,
  WaitingPerson,
} from '../../shared/types';

async function call<T>(method: string, path: string, body?: unknown, session?: string): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api${path}`, {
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

// My account. The browser sends the login cookie by itself, and scripts cannot read it.
export const getMe = () => call<{ me: Me | null; google: boolean }>('GET', '/me');
export const signUp = (who: { name: string; email: string; password: string }) => call<Me>('POST', '/signup', who);
export const signIn = (who: { email: string; password: string }) => call<Me>('POST', '/login', who);
export const signOut = () => call<void>('POST', '/logout');
export const rename = (name: string) => call<Me>('PATCH', '/me', { name });
export const changePassword = (change: { current?: string; new: string }) => call<Me>('PUT', '/me/password', change);
/** Answers with the page of Google where the person continues. */
export const connectGoogle = (password: string) => call<{ address: string }>('POST', '/me/google', { password });
export const disconnectGoogle = (password: string) => call<Me>('DELETE', '/me/google', { password });
export const deleteAccount = (password?: string) => call<void>('DELETE', '/me', { password });

// My meetings
export const myMeetings = () => call<ListedMeeting[]>('GET', '/me/meetings');
export const bringMeetings = (meetings: { code: string; hostKey?: string; at: number }[]) =>
  call<void>('POST', '/me/meetings', { meetings });
export const changeMeeting = (code: string, change: { title: string; plan: Plan | null }) =>
  call<void>('PUT', `/me/meetings/${code}`, change);
export const deleteMeeting = (code: string) => call<void>('DELETE', `/me/meetings/${code}`);

export const createMeeting = (details: { title?: string; plan?: Plan } = {}) =>
  call<{ code: string }>('POST', '/meetings', details);
export const getMeeting = (code: string) => call<MeetingSummary>('GET', `/meetings/${code}`);
export const join = (code: string, who: { name: string; hostKey?: string; session?: string }) =>
  call<JoinAnswer>('POST', `/meetings/${code}/join`, who);
export const checkRequest = (code: string, id: string) => call<RequestAnswer>('GET', `/meetings/${code}/requests/${id}`);
/** "keepalive" lets this finish while the page closes. */
export const stopWaiting = (code: string, id: string) =>
  void fetch(`/api/meetings/${code}/requests/${id}`, { method: 'DELETE', keepalive: true }).catch(() => {});

/** Shows something about me to everybody in the call. Only the server may change this, or a guest could change their name. */
export const statusApi = (code: string, session: string) => (change: MyStatus) =>
  call<void>('PATCH', `/meetings/${code}/me`, change, session);
export type SetStatus = ReturnType<typeof statusApi>;

/** Actions for hosts. The server checks the session every time. */
export const hostApi = (code: string, session: string) => ({
  waiting: () => call<WaitingPerson[]>('GET', `/meetings/${code}/waiting`, undefined, session),
  answer: (ids: string[], admit: boolean) =>
    call<WaitingPerson[]>('POST', `/meetings/${code}/waiting`, { ids, admit }, session),
  change: (change: { title?: string; settings?: Partial<Settings> }) =>
    call<void>('PATCH', `/meetings/${code}`, change, session),
  mute: (source: MuteSource, identity?: string) => call<void>('POST', `/meetings/${code}/mute`, { source, identity }, session),
  lowerHands: (identity?: string) => call<void>('POST', `/meetings/${code}/lower-hands`, { identity }, session),
  setHost: (identity: string, host: boolean) =>
    call<void>('PUT', `/meetings/${code}/people/${identity}/host`, { host }, session),
  setSigns: (identity: string, allowed: boolean) =>
    call<void>('PUT', `/meetings/${code}/people/${identity}/signs`, { allowed }, session),
  remove: (identity: string) => call<void>('DELETE', `/meetings/${code}/people/${identity}`, undefined, session),
  end: () => call<void>('POST', `/meetings/${code}/end`, undefined, session),
});
export type HostApi = ReturnType<typeof hostApi>;
