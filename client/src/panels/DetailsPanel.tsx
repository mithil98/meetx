import { Copy } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import type { HostApi } from '../api';
import type { MeetingInfo } from '../call/useMeetingInfo';
import { meetingLink } from '../route';
import { Button } from '../ui/Button';
import { copyLink } from '../ui/copy';
import { TextField } from '../ui/Fields';
import { showToast } from '../ui/toasts';
import { Panel } from './Panel';

type DetailsPanelProps = { code: string; info: MeetingInfo; host: HostApi; onClose: () => void };

export function DetailsPanel({ code, info, host, onClose }: DetailsPanelProps) {
  const [title, setTitle] = useState(info.title);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await host.change({ title });
      showToast('Meeting name saved.', { seconds: 3 });
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  return (
    <Panel title="Meeting details" onClose={onClose}>
      <div className="flex flex-col gap-6 overflow-y-auto overscroll-contain px-5 pb-5">
        <div>
          <h3 className="text-sm font-medium">Link to join</h3>
          <p className="mt-2 rounded-field bg-control px-4 py-3 wrap-anywhere" translate="no">{meetingLink(code)}</p>
          <Button small className="mt-3" onClick={() => copyLink(code)}>
            <Copy size={18} />
            Copy link
          </Button>
        </div>
        {info.isHost && (
          <form onSubmit={save} className="flex flex-col items-start gap-3">
            <TextField label="Meeting name" name="title" autoComplete="off" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} className="w-full" />
            <Button small look="quiet" type="submit" disabled={title.trim() === info.title}>
              Save name
            </Button>
          </form>
        )}
      </div>
    </Panel>
  );
}
