import { useRoomContext } from '@livekit/components-react';
import { type Participant, RoomEvent, Track, type TrackPublication } from 'livekit-client';
import { type RefObject, useEffect, useRef } from 'react';
import { chime } from '../media/chime';
import { showToast } from '../ui/toasts';
import type { MeetingInfo } from './useMeetingInfo';

/** Above this many people, joining and leaving makes no sound. */
const QUIET_ABOVE = 10;

/** Short messages about what other people do. */
export function useRoomNews({ isHost, known }: MeetingInfo, micPressedAt: RefObject<number>) {
  const room = useRoomContext();

  useEffect(() => {
    const nameOf = (person: Participant) => person.name || 'Guest';
    const small = () => room.numParticipants <= QUIET_ABOVE;

    const joined = (person: Participant) => {
      showToast(`${nameOf(person)} joined`, { id: 'people', seconds: 3 });
      if (small()) chime('join');
    };
    const left = (person: Participant) => {
      showToast(`${nameOf(person)} left`, { id: 'people', seconds: 3 });
      if (small()) chime('leave');
    };
    const changed = (change: Record<string, string>, person: Participant) => {
      if (person.isLocal) return;
      if (change.hand) {
        showToast(`${nameOf(person)} raised a hand`, { id: `hand-${person.identity}` });
        chime('hand');
      }
      if (change.recording) showToast(`${nameOf(person)} is recording this meeting`, { seconds: 8 });
    };
    const muted = (track: TrackPublication, person: Participant) => {
      const byMe = Date.now() - micPressedAt.current < 1500;
      if (person.isLocal && track.source === Track.Source.Microphone && !byMe) showToast('A host muted you.', { id: 'mic' });
    };

    room.on(RoomEvent.ParticipantConnected, joined);
    room.on(RoomEvent.ParticipantDisconnected, left);
    room.on(RoomEvent.ParticipantAttributesChanged, changed);
    room.on(RoomEvent.TrackMuted, muted);
    return () => {
      room.off(RoomEvent.ParticipantConnected, joined);
      room.off(RoomEvent.ParticipantDisconnected, left);
      room.off(RoomEvent.ParticipantAttributesChanged, changed);
      room.off(RoomEvent.TrackMuted, muted);
    };
  }, [room, micPressedAt]);

  // Say when I become a host during the call, but not when I join as one.
  const wasHost = useRef<boolean>(undefined);
  useEffect(() => {
    if (!known) return;
    if (wasHost.current === false && isHost) showToast('You are now a host.');
    if (wasHost.current && !isHost) showToast('You are no longer a host.');
    wasHost.current = isHost;
  }, [isHost, known]);
}
