// Animated icons for every page. Icons that only a meeting needs are in call/icons.ts, so the Home page stays small.
import * as Plain from '@phosphor-icons/react';
import { animated } from './animatedIcon';

export const ArrowRight = animated(Plain.ArrowRight, 'right');
export const CalendarPlus = animated(Plain.CalendarPlus, 'up');
export const CaretDown = animated(Plain.CaretDown, 'down');
export const Copy = animated(Plain.Copy, 'away');
export const DotsThree = animated(Plain.DotsThree, 'grow');
export const DownloadSimple = animated(Plain.DownloadSimple, 'down');
export const EnvelopeSimple = animated(Plain.EnvelopeSimple, 'up');
export const Eye = animated(Plain.Eye, 'grow', { pops: true });
export const EyeSlash = animated(Plain.EyeSlash, 'shrink', { pops: true });
export const Gear = animated(Plain.Gear, 'turn');
export const LinkSimple = animated(Plain.LinkSimple, 'ring');
export const PencilSimple = animated(Plain.PencilSimple, 'wave', { origin: 'bottom left' });
export const Plus = animated(Plain.Plus, 'turn');
export const SignOut = animated(Plain.SignOut, 'right');
export const Trash = animated(Plain.Trash, 'ring', { origin: 'bottom' });
export const UserCircle = animated(Plain.UserCircle, 'grow');
export const VideoCamera = animated(Plain.VideoCamera, 'right', { pops: true });
export const X = animated(Plain.X, 'turn');
