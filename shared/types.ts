// What the server and the browser app send to each other.

/** open: anyone with the link walks in. ask: the host lets people in. locked: nobody new. */
export type Access = 'open' | 'ask' | 'locked';

/** What guests may do. Hosts may always do everything. */
export type Settings = {
  access: Access;
  allowMic: boolean;
  allowCamera: boolean;
  allowScreen: boolean;
  allowChat: boolean;
  allowReactions: boolean;
  /** Share sign language captions. */
  allowSigns: boolean;
  /** Shows sign language captions in this meeting. This one is for everybody, also for hosts. */
  showSigns: boolean;
};

/** Stored in the video room by our server. People in the call can read it but not change it. */
export type RoomInfo = {
  title: string;
  settings: Settings;
  hosts: string[];
  /** People whose sign language captions a host turned off. */
  signsOff: string[];
};

export type MeetingSummary = {
  code: string;
  title: string;
  access: Access;
  people: number;
  /** I own this meeting. */
  host: boolean;
};

/** What people see about their own account. */
export type Me = { email: string; name: string; picture: string | null; hasPassword: boolean; hasGoogle: boolean };

/** When a meeting takes place, if somebody planned it. startsAt is in milliseconds since 1970. */
export type Plan = { startsAt: number; minutes: number };

/** One line in my list of meetings. */
export type ListedMeeting = {
  code: string;
  title: string;
  plan: Plan | null;
  /** When I made or last joined it. */
  usedAt: number;
  host: boolean;
  /** How many people are in the call now. */
  people: number;
};

export type Joined = {
  status: 'joined';
  /** Lets the browser into the video room. */
  token: string;
  url: string;
  /** Proves to our own server who this person is. */
  session: string;
  identity: string;
};
export type Waiting = { status: 'waiting'; requestId: string; hostHere: boolean };
export type JoinAnswer = Joined | Waiting | { status: 'denied' };
/** expired: the server no longer knows the request, for example after a restart. Ask again. */
export type RequestAnswer = JoinAnswer | { status: 'expired' };

/** signedIn is false for guests without an account, who can type any name. */
export type WaitingPerson = { id: string; name: string; signedIn: boolean };
export type MuteSource = 'mic' | 'camera' | 'screen';
/** Facts about me that everybody in the call can see. Only the ones that change are sent. */
export type MyStatus = { hand?: boolean; captions?: boolean; signs?: boolean; recording?: boolean };
