import { Copy, ShareNetwork } from '../call/icons';
import { meetingLink } from '../route';
import { Button } from './Button';
import { copyLink } from './copy';

/** The link to a meeting, with the ways to send it. */
export function ShareLink({ code }: { code: string }) {
  // Opens the share window of the phone or computer: WhatsApp, email and so on. Closing it is not a problem.
  const share = () => navigator.share({ title: 'MeetX meeting', url: meetingLink(code) }).catch(() => {});
  return (
    <>
      <p className="rounded-field bg-control px-3 py-2 text-sm wrap-anywhere" translate="no">
        {meetingLink(code)}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button small onClick={() => copyLink(code)}>
          <Copy size={18} />
          Copy link
        </Button>
        {'share' in navigator && (
          <Button small look="quiet" onClick={share}>
            <ShareNetwork size={18} />
            Share
          </Button>
        )}
      </div>
    </>
  );
}
