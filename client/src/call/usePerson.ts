import { type Participant, ParticipantEvent } from 'livekit-client';
import { useEffect, useReducer } from 'react';

const EVENTS = [
  ParticipantEvent.TrackMuted,
  ParticipantEvent.TrackUnmuted,
  ParticipantEvent.TrackPublished,
  ParticipantEvent.TrackUnpublished,
  ParticipantEvent.TrackSubscribed,
  ParticipantEvent.TrackUnsubscribed,
  ParticipantEvent.LocalTrackPublished,
  ParticipantEvent.LocalTrackUnpublished,
  ParticipantEvent.IsSpeakingChanged,
  ParticipantEvent.AttributesChanged,
  ParticipantEvent.ConnectionQualityChanged,
  ParticipantEvent.ParticipantNameChanged,
] as const;

/** Redraws a component whenever something about this person changes. */
export function usePerson(person: Participant) {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    for (const event of EVENTS) person.on(event, redraw);
    return () => {
      for (const event of EVENTS) person.off(event, redraw);
    };
  }, [person]);

  return {
    name: person.name || 'Guest',
    micOn: person.isMicrophoneEnabled,
    cameraOn: person.isCameraEnabled,
    speaking: person.isSpeaking && person.isMicrophoneEnabled,
    /** The time the hand went up, or 0. */
    hand: Number(person.attributes.hand) || 0,
    quality: person.connectionQuality,
  };
}
