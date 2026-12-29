import { createLocalAudioTrack, createLocalVideoTrack, type LocalAudioTrack, type LocalVideoTrack, TrackEvent } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { applyBackground } from '../media/background';
import { cameraOptions, deviceLost, deviceProblem, micOptions } from '../media/devices';
import { getPrefs, usePrefs } from '../storage';
import { showToast } from '../ui/toasts';

/** Asks once for both devices the first time, so the person sees one question instead of two. */
async function askOnce() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    for (const track of stream.getTracks()) track.stop();
  } catch {
    // Each device reports its own problem below.
  }
}

/** The camera and microphone before joining. handOver() gives them to the call without restarting them. */
export function usePreview() {
  const { cameraOn, cameraId, micOn, micId, noiseSuppression, background } = usePrefs();
  const [ready, setReady] = useState(false);
  const [video, setVideo] = useState<LocalVideoTrack>();
  const [audio, setAudio] = useState<LocalAudioTrack>();
  const [problems, setProblems] = useState<{ camera?: string; mic?: string }>({});
  const handedOver = useRef(false);

  useEffect(() => {
    if (cameraOn && micOn) void askOnce().then(() => setReady(true));
    else setReady(true);
    // Only when the page opens.
  }, []);

  useEffect(() => {
    if (!ready || !cameraOn) return;
    let closed = false;
    let track: LocalVideoTrack | undefined;
    setProblems((old) => ({ ...old, camera: undefined }));
    createLocalVideoTrack(cameraOptions(getPrefs()))
      .then((created) => {
        track = created;
        if (closed) return track.stop();
        setVideo(track);
        track.once(TrackEvent.Ended, () => {
          if (closed || handedOver.current) return;
          setVideo(undefined);
          setProblems((old) => ({ ...old, camera: deviceLost('camera') }));
        });
      })
      .catch((error) => !closed && setProblems((old) => ({ ...old, camera: deviceProblem(error, 'camera') })));
    return () => {
      closed = true;
      if (!handedOver.current) track?.stop();
      setVideo(undefined);
    };
  }, [ready, cameraOn, cameraId]);

  useEffect(() => {
    if (!ready || !micOn) return;
    let closed = false;
    let track: LocalAudioTrack | undefined;
    setProblems((old) => ({ ...old, mic: undefined }));
    createLocalAudioTrack(micOptions(getPrefs()))
      .then((created) => {
        track = created;
        if (closed) track.stop();
        else setAudio(track);
      })
      .catch((error) => !closed && setProblems((old) => ({ ...old, mic: deviceProblem(error, 'microphone') })));
    return () => {
      closed = true;
      if (!handedOver.current) track?.stop();
      setAudio(undefined);
    };
  }, [ready, micOn, micId, noiseSuppression]);

  useEffect(() => {
    if (video) applyBackground(video, background).catch(() => showToast('The background effect did not start.'));
  }, [video, background]);

  function handOver() {
    handedOver.current = true;
    return [video, audio].filter((track) => track !== undefined);
  }

  return { video, audio, problems, handOver };
}
