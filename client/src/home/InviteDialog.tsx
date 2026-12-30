import { meetingLink } from '../route';
import { Button } from '../ui/Button';
import { copyText } from '../ui/copy';
import { Dialog } from '../ui/Dialog';
import { CalendarPlus, Copy, DownloadSimple } from '../ui/icons';
import { saveFile } from '../ui/saveFile';
import { calendarFile, googleCalendarLink, invitation } from './calendar';
import type { Details } from './PlanDialog';

type InviteDialogProps = { title: string; meeting: Details & { code: string }; onClose: () => void };

/** Everything to send to the people you want to meet. */
export function InviteDialog({ title, meeting, onClose }: InviteDialogProps) {
  const link = meetingLink(meeting.code);
  const text = invitation({ ...meeting, link });
  const { plan } = meeting;

  return (
    <Dialog title={title} onClose={onClose}>
      <p className="rounded-field bg-control px-4 py-3 whitespace-pre-line wrap-anywhere">{text}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => copyText(text, 'Invitation copied.')}>
          <Copy size={20} />
          Copy invitation
        </Button>
        <Button look="quiet" onClick={() => copyText(link, 'Meeting link copied.')}>
          Copy only the link
        </Button>
      </div>
      {plan && (
        <div className="mt-6">
          <h3 className="font-medium">Add it to your calendar</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={googleCalendarLink({ ...meeting, link, plan })}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium inset-ring inset-ring-line hover:bg-control"
            >
              <CalendarPlus size={18} />
              Google Calendar
            </a>
            <Button
              small
              look="quiet"
              onClick={() => saveFile(new Blob([calendarFile({ ...meeting, link, plan })], { type: 'text/calendar' }), `${meeting.code}.ics`)}
            >
              <DownloadSimple size={18} />
              Calendar file
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
