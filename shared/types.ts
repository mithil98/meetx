// What the server sends to the browser app. server/src/types.rs describes the same data in Rust, so change both files.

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

export type MeetingSummary = { code: string; title: string; access: Access; people: number };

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

export type WaitingPerson = { id: string; name: string };
export type MuteSource = 'mic' | 'camera' | 'screen';
