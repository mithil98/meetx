import { useRoomContext } from '@livekit/components-react';
import { type LocalAudioTrack, RoomEvent, Track, TrackEvent } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import type { SetStatus } from '../api';
import { saveFile } from '../ui/saveFile';
import { showToast } from '../ui/toasts';

const TYPES = ['video/mp4;codecs=avc1.64002A,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'];

/**
 * Records this browser tab, with everybody's sound and my microphone, and saves a video file on this computer.
 * ponytail: kept in browser memory until saved. For very long meetings, use LiveKit Egress on the server.
 */
export function useRecording(setStatus: SetStatus) {
  const room = useRoomContext();
  const [recording, setRecording] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  // Closing the tab now would lose the recording, so the browser asks first.
  useEffect(() => {
    if (!recording) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recording]);

  async function start() {
    if (!navigator.mediaDevices?.getDisplayMedia) return showToast('This browser cannot record. Use Chrome or Edge on a computer.');
    let screen: MediaStream;
    try {
      screen = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
      } as DisplayMediaStreamOptions);
    } catch {
      return; // The person closed the picker.
    }

    // Mix the sound of the tab with my own microphone, which the tab does not play.
    const audio = new AudioContext();
    const mixed = audio.createMediaStreamDestination();
    if (screen.getAudioTracks().length > 0) audio.createMediaStreamSource(screen).connect(mixed);
    // The microphone may start later, or change to another device. Then connect it again.
    let mic: LocalAudioTrack | undefined;
    let micSound: MediaStreamAudioSourceNode | undefined;
    const disconnectMic = () => {
      mic?.off(TrackEvent.Restarted, connectMic);
      micSound?.disconnect();
      mic = micSound = undefined;
    };
    const connectMic = () => {
      disconnectMic();
      mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack as LocalAudioTrack | undefined;
      if (!mic) return;
      mic.on(TrackEvent.Restarted, connectMic);
      micSound = audio.createMediaStreamSource(new MediaStream([mic.mediaStreamTrack]));
      micSound.connect(mixed);
    };
    connectMic();
    room.on(RoomEvent.LocalTrackPublished, connectMic);

    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...mixed.stream.getTracks()]), {
      mimeType: type,
      videoBitsPerSecond: 3_000_000,
    });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => data.size > 0 && parts.push(data);
    recorder.onstop = () => {
      stop.current = undefined;
      room.off(RoomEvent.LocalTrackPublished, connectMic);
      disconnectMic();
      for (const track of screen.getTracks()) track.stop();
      void audio.close();
      setRecording(false);
      void setStatus({ recording: false }).catch(() => {});
      const ending = recorder.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const day = new Date().toISOString().slice(0, 10);
      saveFile(new Blob(parts, { type: recorder.mimeType }), `meetx-${room.name}-${day}.${ending}`);
      showToast('Recording saved to your downloads.');
    };
    stop.current = () => recorder.state !== 'inactive' && recorder.stop();
    screen.getVideoTracks()[0]?.addEventListener('ended', () => stop.current?.());
    recorder.start(1000);
    setRecording(true);
    void setStatus({ recording: true }).catch(() => {});
  }

  return { recording, start, stop: () => stop.current?.() };
}
export type Recording = ReturnType<typeof useRecording>;
