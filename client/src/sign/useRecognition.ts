// My own sign recognition: camera, worker and the sentence so far. Everything here stays in this browser.
import { useEffect, useRef, useState } from 'react';
import { deviceLost, deviceProblem } from '../media/devices';
import { getPrefs, usePrefs } from '../storage';
import { drawPoints } from './drawPoints';
import { emptySentence, nextSentence } from './sentence';
import type { Picture, WorkerNews } from './worker';

/** At most about 16 pictures per second. More costs battery and does not find more signs. */
const PICTURE_GAP = 60;
/** With fewer than five pictures per second, the model misses most signs. */
const SLOW_GAP = 200;
const NOT_STARTED = 'Sign recognition did not start. Check your internet connection and try again.';

const supported = () =>
  'requestVideoFrameCallback' in HTMLVideoElement.prototype && 'createImageBitmap' in window && 'WebAssembly' in window;

export function useRecognition() {
  const { cameraId } = usePrefs();
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [stream, setStream] = useState<MediaStream>();
  /** The points are drawn here while the panel shows a canvas. */
  const canvas = useRef<HTMLCanvasElement>(null);

  // The time makes every sentence number new, also after a page refresh.
  const [sentence, setSentence] = useState(() => ({ ...emptySentence, number: Date.now() }));
  const newest = useRef(sentence);

  /** Removes the text and starts a new sentence. */
  function clear() {
    newest.current = { ...emptySentence, number: newest.current.number + 1 };
    setSentence(newest.current);
  }

  function toggle(next: boolean) {
    setProblem(undefined);
    if (next && !supported()) return setProblem('This browser cannot recognise signs. Use a current Chrome, Edge, Firefox or Safari.');
    clear();
    setOn(next);
  }

  useEffect(() => {
    if (!on) return;
    let stopped = false;
    let camera: MediaStream | undefined;
    let worker: Worker | undefined;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;

    const fail = (message: string) => {
      if (stopped) return;
      setProblem(message);
      setOn(false);
    };

    let sentAt = 0;
    let seenAt = 0;
    let averageGap = PICTURE_GAP;
    const sendNextPicture = () =>
      video.requestVideoFrameCallback(async () => {
        if (stopped) return;
        const at = performance.now();
        if (at - sentAt < PICTURE_GAP) return sendNextPicture();
        sentAt = at;
        const picture = await createImageBitmap(video).catch(() => undefined);
        if (stopped) return picture?.close();
        if (!picture) return sendNextPicture(); // The camera had no picture at this moment.
        worker!.postMessage({ picture, at } satisfies Picture, [picture]);
      });

    const receive = ({ data }: MessageEvent<WorkerNews>) => {
      if (stopped) return;
      if (data.type === 'problem') return fail(NOT_STARTED);
      if (data.type === 'ready') setReady(true);
      if (data.type === 'seen') {
        const { at, points, look } = data;
        // One long gap is normal, for example after the person looked at another tab.
        if (seenAt) averageGap += (Math.min(at - seenAt, 500) - averageGap) / 10;
        seenAt = at;
        setSlow(averageGap > SLOW_GAP);
        if (canvas.current) drawPoints(canvas.current, points, video.videoWidth, video.videoHeight);
        if (look) {
          const old = newest.current;
          const next = nextSentence(old, { at, hands: Boolean(points.leftHand ?? points.rightHand), look });
          newest.current = next;
          // Most looks change nothing on screen.
          if (next.signs !== old.signs || next.done !== old.done || next.status !== old.status) setSentence(next);
        }
      }
      sendNextPicture();
    };

    async function start() {
      try {
        // Asks for permission here, when the person turns recognition on. It works while the call camera is off.
        camera = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: getPrefs().cameraId || undefined, width: 1280, height: 720, frameRate: 30 },
        });
      } catch (error) {
        return fail(deviceProblem(error, 'camera'));
      }
      if (stopped) return stopCamera();
      camera.getVideoTracks()[0]!.onended = () => fail(deviceLost('camera'));
      video.srcObject = camera;
      setStream(camera);
      await video.play().catch(() => {});
      if (stopped) return;
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = receive;
      worker.onerror = () => fail(NOT_STARTED);
    }
    const stopCamera = () => camera?.getTracks().forEach((track) => track.stop());
    void start();

    // Turning off, another camera, or leaving the call: the camera light goes off and the memory is free again.
    return () => {
      stopped = true;
      worker?.terminate();
      stopCamera();
      video.srcObject = null;
      setStream(undefined);
      setReady(false);
      setSlow(false);
    };
  }, [on, cameraId]);

  return { on, ready, slow, problem, stream, canvas, sentence, toggle, clear };
}
export type Recognition = ReturnType<typeof useRecognition>;
