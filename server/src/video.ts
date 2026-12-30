// Everything that talks to the LiveKit video server.
import { AccessToken, type ParticipantInfo, RoomServiceClient, ServerError, TrackSource } from 'livekit-server-sdk';
import type { MuteSource, RoomInfo, Settings } from '../../shared/types.ts';
import type { Config } from './config.ts';
import type { Meeting } from './store.ts';

export const MAX_PEOPLE = 50;

/** Each call has its own video room. So somebody from an earlier call cannot slip into the next one. */
const roomOf = ({ code, call }: Meeting) => `${code}.${call}`;

const SOURCES: Record<MuteSource, TrackSource[]> = {
  mic: [TrackSource.MICROPHONE],
  camera: [TrackSource.CAMERA],
  screen: [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
};

/** What one person may send. The video server enforces this, not only the buttons on screen. */
function permissionFor(settings: Settings, isHost: boolean) {
  const sources: TrackSource[] = [];
  if (isHost || settings.allowMic) sources.push(...SOURCES.mic);
  if (isHost || settings.allowCamera) sources.push(...SOURCES.camera);
  if (isHost || settings.allowScreen) sources.push(...SOURCES.screen);
  return { canSubscribe: true, canPublish: sources.length > 0, canPublishData: true, canPublishSources: sources };
}

/** Does everything at the same time. A person who just left, or a call that is already over, is no problem. */
async function all(actions: Promise<unknown>[]): Promise<void> {
  for (const result of await Promise.allSettled(actions)) {
    if (result.status === 'fulfilled') continue;
    if (result.reason instanceof ServerError && result.reason.code === 'not_found') continue;
    throw result.reason;
  }
}

export class Video {
  #rooms: RoomServiceClient;
  #config: Config;

  constructor(config: Config) {
    this.#config = config;
    // "ws://..." becomes "http://...", and "wss://..." becomes "https://...".
    const address = config.livekitInternalUrl.replace(/^ws/, 'http');
    this.#rooms = new RoomServiceClient(address, config.apiKey, config.apiSecret);
  }

  /** Creates the room if it does not exist yet. */
  async createRoom(meeting: Meeting): Promise<void> {
    await this.#rooms.createRoom({
      name: roomOf(meeting),
      emptyTimeout: 60,
      departureTimeout: 60,
      maxParticipants: MAX_PEOPLE,
    });
  }

  /** Shows the title, settings and hosts to everybody in the call. */
  async showInfo(meeting: Meeting): Promise<void> {
    const { title, settings, hosts, signsOff } = meeting;
    const info: RoomInfo = { title, settings, hosts, signsOff };
    await this.#rooms.updateRoomMetadata(roomOf(meeting), JSON.stringify(info));
  }

  async people(meeting: Meeting): Promise<ParticipantInfo[]> {
    const room = roomOf(meeting);
    const running = (await this.#rooms.listRooms([room])).length > 0;
    return running ? this.#rooms.listParticipants(room) : [];
  }

  /** How many people are in the calls of these meetings now, by meeting code. */
  async countPeople(meetings: Meeting[]): Promise<Map<string, number>> {
    if (meetings.length === 0) return new Map();
    const rooms = await this.#rooms.listRooms(meetings.map(roomOf));
    const people = new Map(rooms.map((room) => [room.name, room.numParticipants]));
    return new Map(meetings.map((meeting) => [meeting.code, people.get(roomOf(meeting)) ?? 0]));
  }

  makeToken(meeting: Meeting, identity: string, name: string): Promise<string> {
    const { apiKey, apiSecret } = this.#config;
    // The token is only needed to enter. LiveKit renews it for people who stay.
    const token = new AccessToken(apiKey, apiSecret, { identity, name, ttl: '2m' });
    token.addGrant({
      room: roomOf(meeting),
      roomJoin: true,
      // Otherwise a guest could take the name of the host during the call.
      canUpdateOwnMetadata: false,
      ...permissionFor(meeting.settings, meeting.hosts.includes(identity)),
    });
    return token.toJwt();
  }

  /** Applies the permissions of this meeting to everybody in the call. */
  async applyPermissions(meeting: Meeting, present: ParticipantInfo[]): Promise<void> {
    await all(
      present.map(({ identity }) => {
        const permission = permissionFor(meeting.settings, meeting.hosts.includes(identity));
        return this.#rooms.updateParticipant(roomOf(meeting), identity, {
          permission: { ...permission, canUpdateMetadata: false },
        });
      }),
    );
  }

  async mute(meeting: Meeting, people: ParticipantInfo[], source: MuteSource): Promise<void> {
    await all(
      people.flatMap((person) =>
        person.tracks
          .filter((track) => SOURCES[source].includes(track.source) && !track.muted)
          .map((track) => this.#rooms.mutePublishedTrack(roomOf(meeting), person.identity, track.sid, true)),
      ),
    );
  }

  /** Attributes are small facts about a person that everybody in the call can see, such as a raised hand. */
  async setAttributes(meeting: Meeting, identities: string[], attributes: Record<string, string>): Promise<void> {
    await all(identities.map((identity) => this.#rooms.updateParticipant(roomOf(meeting), identity, { attributes })));
  }

  async remove(meeting: Meeting, identity: string): Promise<void> {
    // Tokens made up to this second stop working, so the person cannot walk straight back in.
    // This needs "token_revocation" in livekit.yaml. The time is in seconds, like the times inside a token.
    const revokeTokenTs = BigInt(Math.floor(Date.now() / 1000) + 1);
    await all([this.#rooms.removeParticipant(roomOf(meeting), identity, { revokeTokenTs })]);
  }

  async endRoom(meeting: Meeting): Promise<void> {
    await all([this.#rooms.deleteRoom(roomOf(meeting))]);
  }

  /** For calls that lost their owner. The account has changed already, so a problem here only goes to the log. */
  async endAll(meetings: Meeting[]): Promise<void> {
    for (const [code, people] of await this.countPeople(meetings).catch(() => new Map<string, number>())) {
      if (people === 0) continue;
      const meeting = meetings.find((other) => other.code === code)!;
      await this.endRoom(meeting).catch((problem) => console.error('A call without its owner is still running:', problem));
    }
  }
}
