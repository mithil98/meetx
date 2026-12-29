// Animated icons for every page. Icons that only a meeting needs are in call/icons.ts, so the Home page stays small.
import * as Plain from '@phosphor-icons/react';
import { animated } from './animatedIcon';

export const CaretDown = animated(Plain.CaretDown, 'down');
export const Copy = animated(Plain.Copy, 'away');
export const Gear = animated(Plain.Gear, 'turn');
export const LinkSimple = animated(Plain.LinkSimple, 'ring');
export const Plus = animated(Plain.Plus, 'turn');
export const Trash = animated(Plain.Trash, 'ring', { origin: 'bottom' });
export const VideoCamera = animated(Plain.VideoCamera, 'right', { pops: true });
export const X = animated(Plain.X, 'turn');
