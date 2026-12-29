// Animated icons that only a meeting needs.
import * as Plain from '@phosphor-icons/react';
import { animated } from '../ui/animatedIcon';

export { Copy, Gear, VideoCamera, X } from '../ui/icons';

export const CaretLeft = animated(Plain.CaretLeft, 'left');
export const CaretRight = animated(Plain.CaretRight, 'right');
export const CaretUp = animated(Plain.CaretUp, 'up');
export const ChatCircleText = animated(Plain.ChatCircleText, 'ring', { origin: 'bottom left' });
export const ClosedCaptioning = animated(Plain.ClosedCaptioning, 'grow');
export const CornersOut = animated(Plain.CornersOut, 'grow');
export const DotsThreeVertical = animated(Plain.DotsThreeVertical, 'turn');
export const FileText = animated(Plain.FileText, 'down');
export const HandPalm = animated(Plain.HandPalm, 'wave', { origin: 'bottom' });
export const Info = animated(Plain.Info, 'grow');
export const Keyboard = animated(Plain.Keyboard, 'up');
export const Microphone = animated(Plain.Microphone, 'up', { pops: true });
export const MicrophoneSlash = animated(Plain.MicrophoneSlash, 'shake', { pops: true });
export const MonitorArrowUp = animated(Plain.MonitorArrowUp, 'up');
export const PaperPlaneRight = animated(Plain.PaperPlaneRight, 'right');
export const PhoneDisconnect = animated(Plain.PhoneDisconnect, 'ring');
export const PictureInPicture = animated(Plain.PictureInPicture, 'shrink');
export const PushPin = animated(Plain.PushPin, 'down', { pops: true });
export const PushPinSlash = animated(Plain.PushPinSlash, 'up', { pops: true });
export const Record = animated(Plain.Record, 'grow', { pops: true });
export const Rows = animated(Plain.Rows, 'down');
export const ShareNetwork = animated(Plain.ShareNetwork, 'grow');
export const ShieldCheck = animated(Plain.ShieldCheck, 'grow');
export const Smiley = animated(Plain.Smiley, 'wave');
export const Square = animated(Plain.Square, 'grow');
export const SquaresFour = animated(Plain.SquaresFour, 'shrink');
export const Star = animated(Plain.Star, 'wave');
export const Stop = animated(Plain.Stop, 'shrink', { pops: true });
export const UserMinus = animated(Plain.UserMinus, 'left');
export const UsersThree = animated(Plain.UsersThree, 'up');
export const VideoCameraSlash = animated(Plain.VideoCameraSlash, 'shake', { pops: true });
export const WifiLow = animated(Plain.WifiLow, 'grow');
