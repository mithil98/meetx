import type { AudioCaptureOptions, VideoCaptureOptions } from 'livekit-client';
import { useEffect, useState } from 'react';
import type { Prefs } from '../storage';

export const cameraOptions = (prefs: Prefs): VideoCaptureOptions => ({
  deviceId: prefs.cameraId || undefined,
  resolution: { width: 1280, height: 720, frameRate: 30 },
});

export const micOptions = (prefs: Prefs): AudioCaptureOptions => ({
  deviceId: prefs.micId || undefined,
  echoCancellation: true,
  autoGainControl: true,
  noiseSuppression: prefs.noiseSuppression,
});

/** Lists microphones, cameras or speakers, and updates when one is plugged in. */
export function useDevices(kind: MediaDeviceKind, refresh?: unknown): MediaDeviceInfo[] {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (!navigator.mediaDevices) return;
    const read = async () => {
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default'));
    };
    void read();
    navigator.mediaDevices.addEventListener('devicechange', read);
    return () => navigator.mediaDevices.removeEventListener('devicechange', read);
  }, [kind, refresh]);
  return devices;
}

/** Turns a browser error into a sentence that says what to do. */
/** For a camera or microphone that stops by itself, for example because it was unplugged. */
export const deviceLost = (device: string) => `Your ${device} stopped. Check that it is connected, then turn it on again.`;

export function deviceProblem(error: unknown, device: 'camera' | 'microphone' | 'screen'): string {
  const name = error instanceof Error ? error.name : '';
  if (!navigator.mediaDevices) return 'Camera and microphone need a secure (https) address.';
  if (name === 'NotAllowedError') return `Your ${device} is blocked. Allow it from the icon in the address bar.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${device} found. Connect one and try again.`;
  if (name === 'NotReadableError') return `Your ${device} is busy. Close other apps that use it and try again.`;
  return `Your ${device} did not start. Try again.`;
}
