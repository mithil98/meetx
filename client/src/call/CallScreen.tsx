import { RoomContext } from '@livekit/components-react';
import { DisconnectReason, type LocalTrack, Room, RoomEvent, Track } from 'livekit-client';
import { useEffect, useState } from 'react';
import type { Joined } from '../../../shared/types';
import { cameraOptions, micOptions } from '../media/devices';
import type { LeaveReason } from '../Meeting';
import { getPrefs } from '../storage';
import { InCall } from './InCall';

function reasonFor(reason?: DisconnectReason): LeaveReason {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
      return 'left';
    case DisconnectReason.PARTICIPANT_REMOVED:
      return 'removed';
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return 'ended';
    case DisconnectReason.DUPLICATE_IDENTITY:
      return 'other-tab';
    default:
      return 'lost';
  }
}

type CallScreenProps = {
  code: string;
  joined: Joined;
  /** Camera and microphone that were already running in the lobby. */
  tracks: LocalTrack[];
  onLeft: (reason: LeaveReason) => void;
};

/** Connects to the video room and stays connected until the person leaves. */
export function CallScreen({ code, joined, tracks, onLeft }: CallScreenProps) {
  const [connected, setConnected] = useState(false);
  const [room] = useState(
    () =>
      new Room({
        // Ask for smaller pictures for small tiles, and stop sending sizes that nobody watches.
        adaptiveStream: true,
        dynacast: true,
      }),
  );

  useEffect(() => {
    const leave = (reason?: DisconnectReason) => onLeft(reasonFor(reason));
    room.on(RoomEvent.Disconnected, leave);

    async function connect() {
      const me = room.localParticipant;
      await room.connect(joined.url, joined.token);
      // Before the buttons appear. A button pressed too early would start a second camera or microphone.
      const results = await Promise.allSettled(tracks.map((track) => me.publishTrack(track)));
      // The host may not allow this device.
      results.forEach((result, index) => result.status === 'rejected' && tracks[index]!.stop());
      setConnected(true);

      // A quick person joins before the lobby has started the camera or microphone. Then start it here.
      const missing = (kind: Track.Kind) => !tracks.some((track) => track.kind === kind);
      const { micOn, cameraOn } = getPrefs();
      if (micOn && missing(Track.Kind.Audio)) me.setMicrophoneEnabled(true, micOptions(getPrefs())).catch(() => {});
      if (cameraOn && missing(Track.Kind.Video)) me.setCameraEnabled(true, cameraOptions(getPrefs())).catch(() => {});
    }
    connect().catch(() => onLeft('lost'));

    return () => {
      room.off(RoomEvent.Disconnected, leave);
      for (const track of tracks) track.stop();
      void room.disconnect();
    };
  }, [room]);

  return (
    <div className="h-dvh overflow-hidden bg-page text-text scheme-dark">
      {connected ? (
        <RoomContext.Provider value={room}>
          <InCall code={code} session={joined.session} />
        </RoomContext.Provider>
      ) : (
        <p role="status" className="flex h-full items-center justify-center text-lg text-muted">
          Joining…
        </p>
      )}
    </div>
  );
}
