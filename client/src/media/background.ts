// Background blur and pictures. The camera picture is processed on this computer only.
import type { BackgroundProcessorOptions, BackgroundProcessorWrapper } from '@livekit/track-processors';
import type { LocalVideoTrack } from 'livekit-client';
import type { Background } from '../storage';

export const BACKGROUNDS: { id: Background; label: string; image?: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'blur-light', label: 'Light blur' },
  { id: 'blur-strong', label: 'Strong blur' },
  { id: 'studio', label: 'Grey studio', image: '/backgrounds/studio.jpg' },
  { id: 'clay', label: 'Clay studio', image: '/backgrounds/clay.jpg' },
  { id: 'forest', label: 'Green studio', image: '/backgrounds/forest.jpg' },
];

let customImage = '';
export const getCustomImage = () => customImage;
export function setCustomImage(file: File) {
  if (customImage) URL.revokeObjectURL(customImage);
  customImage = URL.createObjectURL(file);
}

type Mode = { mode: 'background-blur'; blurRadius: number } | { mode: 'virtual-background'; imagePath: string };

function modeFor(background: Background): Mode | undefined {
  if (background === 'none') return undefined;
  if (background === 'blur-light') return { mode: 'background-blur', blurRadius: 6 };
  if (background === 'blur-strong') return { mode: 'background-blur', blurRadius: 18 };
  const image = background === 'custom' ? customImage : BACKGROUNDS.find((b) => b.id === background)?.image;
  return image ? { mode: 'virtual-background', imagePath: image } : undefined;
}

// Changes to one track run one after another, so quick clicks cannot overlap.
const queue = new WeakMap<LocalVideoTrack, Promise<void>>();
/** What each track shows now, so the call does not repeat what the lobby already did. */
const shown = new WeakMap<LocalVideoTrack, string>();

export function applyBackground(track: LocalVideoTrack, background: Background): Promise<void> {
  const next = (queue.get(track) ?? Promise.resolve()).catch(() => {}).then(() => change(track, background));
  queue.set(track, next);
  return next;
}

async function change(track: LocalVideoTrack, background: Background) {
  const mode = modeFor(background);
  const wanted = JSON.stringify(mode ?? 'none');
  if ((shown.get(track) ?? '"none"') === wanted) return;
  await show(track, mode);
  shown.set(track, wanted);
}

async function show(track: LocalVideoTrack, mode: Mode | undefined) {
  const current = track.getProcessor() as BackgroundProcessorWrapper | undefined;
  if (!mode) return void (current && (await track.stopProcessor()));
  if (current) return void (await current.switchTo(mode));

  // Loaded only when needed, because it is large.
  const { BackgroundProcessor, supportsBackgroundProcessors } = await import('@livekit/track-processors');
  if (!supportsBackgroundProcessors()) throw new Error('This browser cannot change the background.');
  const options: BackgroundProcessorOptions = {
    ...mode,
    assetPaths: { tasksVisionFileSet: '/vision', modelAssetPath: '/vision/selfie_segmenter.tflite' },
  };
  await track.setProcessor(BackgroundProcessor(options));
}
