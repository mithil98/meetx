import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import { type LocalTrack, type LocalVideoTrack, ScreenSharePresets, Track, TrackEvent } from 'livekit-client';
import { useEffect, useRef } from 'react';
import { applyBackground } from '../media/background';
import { cameraOptions, deviceLost, deviceProblem, micOptions } from '../media/devices';
import { getPrefs, setPrefs, usePrefs } from '../storage';
import { showToast } from '../ui/toasts';
import type { MeetingInfo } from './useMeetingInfo';

/** My microphone, camera and screen, and the buttons that switch them. */
export function useMyMedia({ can }: MeetingInfo) {
  const room = useRoomContext();
  const { isMicrophoneEnabled: micOn, isCameraEnabled: cameraOn, isScreenShareEnabled: sharing, cameraTrack, microphoneTrack } =
    useLocalParticipant({ room });
  const { micId, cameraId, speakerId, noiseSuppression, background } = usePrefs();
  const me = room.localParticipant;

  /** When I last pressed the button myself. Used to notice that a host muted me. */
  const micPressedAt = useRef(0);

  async function setMic(on: boolean) {
    if (on && !can.mic) return showToast('The host has turned off microphones.', { id: 'mic' });
    micPressedAt.current = Date.now();
    try {
      await me.setMicrophoneEnabled(on, micOptions(getPrefs()));
      setPrefs({ micOn: on });
    } catch (error) {
      showToast(deviceProblem(error, 'microphone'), { id: 'mic' });
    }
  }

  async function setCamera(on: boolean) {
    if (on && !can.camera) return showToast('The host has turned off cameras.', { id: 'camera' });
    try {
      await me.setCameraEnabled(on, cameraOptions(getPrefs()));
      setPrefs({ cameraOn: on });
    } catch (error) {
      showToast(deviceProblem(error, 'camera'), { id: 'camera' });
    }
  }

  async function setSharing(on: boolean) {
    if (on && !can.screen) return showToast('Only hosts can share their screen in this meeting.', { id: 'screen' });
    if (on && !navigator.mediaDevices?.getDisplayMedia) {
      return showToast('This browser cannot share the screen. Use a computer.', { id: 'screen' });
    }
    try {
      await me.setScreenShareEnabled(on, {
        audio: true,
        contentHint: 'detail',
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
        resolution: ScreenSharePresets.h1080fps15.resolution,
      });
    } catch (error) {
      // Closing the picker also gives NotAllowedError, and needs no message.
      if ((error as Error).name !== 'NotAllowedError') showToast(deviceProblem(error, 'screen'), { id: 'screen' });
    }
  }

  // Settings changed during the call. setDeviceId waits if the device is off.
  useDeviceChange(micId, () => me.getTrackPublication(Track.Source.Microphone)?.audioTrack?.setDeviceId(micId || 'default'));
  useDeviceChange(cameraId, () => me.getTrackPublication(Track.Source.Camera)?.videoTrack?.setDeviceId(cameraId || 'default'));
  useEffect(() => {
    if (speakerId) room.switchActiveDevice('audiooutput', speakerId).catch(() => {});
  }, [room, speakerId]);

  const usedNoise = useRef(noiseSuppression);
  useEffect(() => {
    if (!micOn || usedNoise.current === noiseSuppression) return;
    usedNoise.current = noiseSuppression;
    void me.getTrackPublication(Track.Source.Microphone)?.audioTrack?.restartTrack(micOptions(getPrefs()));
  }, [me, micOn, noiseSuppression]);

  const camera = cameraTrack?.videoTrack as LocalVideoTrack | undefined;
  useEffect(() => {
    if (camera) applyBackground(camera, background).catch(() => showToast('The background effect did not start.'));
  }, [camera, background]);

  // A device can stop by itself. LiveKit first tries another one. If that fails, tell the person.
  const microphone = microphoneTrack?.audioTrack as LocalTrack | undefined;
  useEffect(() => {
    const watch = (track: LocalTrack | undefined, device: 'camera' | 'microphone') => {
      const lost = () => {
        if (device === 'microphone') micPressedAt.current = Date.now(); // So this is not shown as "A host muted you".
        setTimeout(() => track?.isMuted && showToast(deviceLost(device), { id: device, seconds: 10 }), 1000);
      };
      track?.on(TrackEvent.Ended, lost);
      return () => void track?.off(TrackEvent.Ended, lost);
    };
    const stops = [watch(camera, 'camera'), watch(microphone, 'microphone')];
    return () => stops.forEach((stop) => stop());
  }, [camera, microphone]);

  return { micOn, cameraOn, sharing, setMic, setCamera, setSharing, micPressedAt };
}
export type MyMedia = ReturnType<typeof useMyMedia>;

/** Runs when the chosen device changes, but not on the first draw. */
function useDeviceChange(id: string, change: () => Promise<unknown> | undefined) {
  const used = useRef(id);
  useEffect(() => {
    if (used.current === id) return;
    used.current = id;
    change()?.catch(() => showToast('That device did not start. Choose another one in Settings.', { id: 'device' }));
  });
}
