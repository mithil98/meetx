// Everything that talks to the LiveKit video server.
import { AccessToken, type ParticipantInfo, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import type { MuteSource, RoomInfo, Settings } from '../../shared/types.ts';
import { config } from './config.ts';
import type { Meeting } from './store.ts';

const rooms = new RoomServiceClient(config.livekitInternalUrl.replace(/^ws/, 'http'), config.apiKey, config.apiSecret);
const MAX_PEOPLE = 50;

/** What one person may send. The video server enforces this, not only the buttons on screen. */
export function permissionFor(settings: Settings, isHost: boolean) {
  const sources: TrackSource[] = [];
  if (isHost || settings.allowMic) sources.push(TrackSource.MICROPHONE);
  if (isHost || settings.allowCamera) sources.push(TrackSource.CAMERA);
  if (isHost || settings.allowScreen) sources.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  return { canSubscribe: true, canPublish: sources.length > 0, canPublishData: true, canPublishSources: sources };
}

const infoOf = ({ title, settings, hosts }: Meeting) =>
  JSON.stringify({ title, settings, hosts } satisfies RoomInfo);

/** Creates the room if needed and refreshes its information. */
export async function openRoom(meeting: Meeting): Promise<void> {
  await rooms.createRoom({ name: meeting.code, emptyTimeout: 60, departureTimeout: 60, maxParticipants: MAX_PEOPLE });
  await rooms.updateRoomMetadata(meeting.code, infoOf(meeting));
}

export async function people(code: string): Promise<ParticipantInfo[]> {
  const [room] = await rooms.listRooms([code]);
  return room ? rooms.listParticipants(code) : [];
}

export function makeToken(meeting: Meeting, identity: string, name: string): Promise<string> {
  const { canPublishSources, ...rest } = permissionFor(meeting.settings, meeting.hosts.includes(identity));
  // The token is only needed to enter. LiveKit renews it for people who stay.
  const token = new AccessToken(config.apiKey, config.apiSecret, { identity, name, ttl: '2m' });
  token.addGrant({ room: meeting.code, roomJoin: true, canUpdateOwnMetadata: true, canPublishSources, ...rest });
  return token.toJwt();
}

/** Tells everybody in the call about new settings or hosts, and applies the new permissions. */
export async function applyMeeting(meeting: Meeting): Promise<void> {
  const present = await people(meeting.code);
  if (present.length === 0) return;
  await rooms.updateRoomMetadata(meeting.code, infoOf(meeting));
  await Promise.all(
    present.map(({ identity }) =>
      rooms.updateParticipant(meeting.code, identity, {
        permission: { ...permissionFor(meeting.settings, meeting.hosts.includes(identity)), canUpdateMetadata: true },
      }),
    ),
  );
}

const SOURCES: Record<MuteSource, TrackSource> = {
  mic: TrackSource.MICROPHONE,
  camera: TrackSource.CAMERA,
  screen: TrackSource.SCREEN_SHARE,
};

export async function mute(code: string, person: ParticipantInfo, source: MuteSource): Promise<void> {
  const track = person.tracks.find((t) => t.source === SOURCES[source] && !t.muted);
  if (track) await rooms.mutePublishedTrack(code, person.identity, track.sid, true);
}

export async function lowerHand(code: string, identity: string): Promise<void> {
  await rooms.updateParticipant(code, identity, { attributes: { hand: '' } });
}

export async function remove(code: string, identity: string): Promise<void> {
  // Tokens made up to this second stop working, so the person cannot walk straight back in.
  // This needs "token_revocation" in livekit.yaml.
  await rooms.removeParticipant(code, identity, { revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1) });
}

export async function endRoom(code: string): Promise<void> {
  if ((await rooms.listRooms([code])).length > 0) await rooms.deleteRoom(code);
}
