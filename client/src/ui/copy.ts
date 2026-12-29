import { meetingLink } from '../route';
import { showToast } from './toasts';

export async function copyLink(code: string) {
  try {
    await navigator.clipboard.writeText(meetingLink(code));
    showToast('Meeting link copied.', { id: 'copied', seconds: 3 });
  } catch {
    showToast(`Copy this link: ${meetingLink(code)}`, { id: 'copied', seconds: 15 });
  }
}
