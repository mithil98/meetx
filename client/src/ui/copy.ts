import { meetingLink } from '../route';
import { showToast } from './toasts';

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(done, { id: 'copied', seconds: 3 });
  } catch {
    showToast(`Copy this: ${text}`, { id: 'copied', seconds: 15 });
  }
}

export const copyLink = (code: string) => copyText(meetingLink(code), 'Meeting link copied.');
