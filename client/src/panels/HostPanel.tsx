import { useState } from 'react';
import type { Access, Settings } from '../../../shared/types';
import type { HostApi } from '../api';
import type { MeetingInfo } from '../call/useMeetingInfo';
import { Switch } from '../ui/Fields';
import { run } from '../ui/toasts';
import { Panel } from './Panel';

const ACCESS: { value: Access; label: string; detail: string }[] = [
  { value: 'ask', label: 'Ask to join', detail: 'You let each person in.' },
  { value: 'open', label: 'Open', detail: 'Anyone with the link joins at once.' },
  { value: 'locked', label: 'Locked', detail: 'Nobody new can join.' },
];

const RULES: { key: Exclude<keyof Settings, 'access' | 'showSigns'>; label: string }[] = [
  { key: 'allowMic', label: 'Turn on their microphone' },
  { key: 'allowCamera', label: 'Turn on their camera' },
  { key: 'allowScreen', label: 'Share their screen' },
  { key: 'allowChat', label: 'Send chat messages' },
  { key: 'allowReactions', label: 'Send reactions' },
  { key: 'allowSigns', label: 'Share sign language captions' },
];

export function HostPanel({ info, host, onClose }: { info: MeetingInfo; host: HostApi; onClose: () => void }) {
  // Show the new choice at once, while the server saves it.
  const [pending, setPending] = useState<Partial<Settings>>({});
  const settings = { ...info.settings, ...pending };

  function change(next: Partial<Settings>) {
    setPending(next);
    run(host.change({ settings: next }).finally(() => setPending({})));
  }

  return (
    <Panel title="Host controls" onClose={onClose}>
      <div className="flex flex-col gap-6 overflow-y-auto overscroll-contain px-5 pb-5">
        <fieldset>
          <legend className="font-medium">Who can join</legend>
          <div className="mt-2 flex flex-col gap-2">
            {ACCESS.map(({ value, label, detail }) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-3 rounded-field px-4 py-3 inset-ring inset-ring-line has-checked:inset-ring-2 has-checked:inset-ring-accent has-focus-visible:outline-2 has-focus-visible:outline-accent"
              >
                <input type="radio" name="access" className="size-5 accent-accent" checked={settings.access === value} onChange={() => change({ access: value })} />
                <span>
                  <span className="block">{label}</span>
                  <span className="block text-sm text-muted">{detail}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <section aria-label="What guests can do">
          <h3 className="font-medium">Guests can</h3>
          <div className="mt-1">
            {RULES.map(({ key, label }) => (
              <Switch key={key} label={label} checked={settings[key]} onChange={(on) => change({ [key]: on })} />
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">Hosts can always do all of this.</p>
        </section>
        <section aria-label="For the whole meeting">
          <h3 className="font-medium">For the whole meeting</h3>
          <div className="mt-1">
            <Switch
              label="Show sign language captions"
              detail="Off hides them for everyone, also those of hosts."
              checked={settings.showSigns}
              onChange={(showSigns) => change({ showSigns })}
            />
          </div>
        </section>
      </div>
    </Panel>
  );
}
