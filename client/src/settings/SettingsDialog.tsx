import { type ReactNode, useState } from 'react';
import { BACKGROUNDS, getCustomImage, setCustomImage } from '../media/background';
import { useDevices } from '../media/devices';
import { type Look, setPrefs, usePrefs } from '../storage';
import { cx } from '../ui/cx';
import { Dialog } from '../ui/Dialog';
import { SelectField, Switch } from '../ui/Fields';

const TABS = ['Audio', 'Video', 'Captions', 'Look'] as const;
export type SettingsTab = (typeof TABS)[number];

const LANGUAGES = [
  ['en-IN', 'English (India)'],
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['hi-IN', 'Hindi'],
  ['bn-IN', 'Bengali'],
  ['gu-IN', 'Gujarati'],
  ['kn-IN', 'Kannada'],
  ['ml-IN', 'Malayalam'],
  ['mr-IN', 'Marathi'],
  ['ta-IN', 'Tamil'],
  ['te-IN', 'Telugu'],
  ['ur-IN', 'Urdu'],
  ['es-ES', 'Spanish'],
  ['fr-FR', 'French'],
  ['de-DE', 'German'],
].map(([value, label]) => ({ value: value!, label: label! }));

export function SettingsDialog({ onClose, start = 'Audio' }: { onClose: () => void; start?: SettingsTab }) {
  const [tab, setTab] = useState<SettingsTab>(start);
  return (
    <Dialog title="Settings" onClose={onClose}>
      <div role="group" aria-label="Settings pages" className="mb-5 flex gap-1 rounded-full bg-control p-1">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
            className={cx('h-10 flex-1 rounded-full font-medium', tab === name ? 'bg-surface' : 'text-muted')}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="flex min-h-80 flex-col gap-4">
        {tab === 'Audio' && <AudioSettings />}
        {tab === 'Video' && <VideoSettings />}
        {tab === 'Captions' && <CaptionSettings />}
        {tab === 'Look' && <LookSettings />}
      </div>
    </Dialog>
  );
}

function DeviceField({ label, kind, value, onChange }: {
  label: string;
  kind: MediaDeviceKind;
  value: string;
  onChange: (id: string) => void;
}) {
  const devices = useDevices(kind);
  const options = [
    { value: '', label: 'System default' },
    ...devices.map((d, i) => ({ value: d.deviceId, label: d.label || `${label} ${i + 1}` })),
  ];
  const known = options.some((o) => o.value === value);
  return <SelectField label={label} value={known ? value : ''} options={options} onChange={onChange} />;
}

function AudioSettings() {
  const prefs = usePrefs();
  return (
    <>
      <DeviceField label="Microphone" kind="audioinput" value={prefs.micId} onChange={(micId) => setPrefs({ micId })} />
      <DeviceField
        label="Speaker"
        kind="audiooutput"
        value={prefs.speakerId}
        onChange={(speakerId) => setPrefs({ speakerId })}
      />
      <Switch
        label="Reduce background noise"
        checked={prefs.noiseSuppression}
        onChange={(noiseSuppression) => setPrefs({ noiseSuppression })}
      />
      <Switch
        label="Notification sounds"
        detail="When someone joins, leaves, asks to join or raises a hand."
        checked={prefs.sounds}
        onChange={(sounds) => setPrefs({ sounds })}
      />
    </>
  );
}

function VideoSettings() {
  const prefs = usePrefs();
  return (
    <>
      <DeviceField label="Camera" kind="videoinput" value={prefs.cameraId} onChange={(cameraId) => setPrefs({ cameraId })} />
      <Switch
        label="Mirror my own picture"
        detail="Others always see you the normal way around."
        checked={prefs.mirror}
        onChange={(mirror) => setPrefs({ mirror })}
      />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Background</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {BACKGROUNDS.map(({ id, label, image }) => (
            <Choice key={id} label={label} image={image} selected={prefs.background === id} onClick={() => setPrefs({ background: id })} />
          ))}
          <label
            className={cx(
              'relative flex h-20 cursor-pointer items-end overflow-hidden rounded-field bg-control bg-cover p-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-accent',
              prefs.background === 'custom' && 'inset-ring-3 inset-ring-accent',
            )}
            style={getCustomImage() ? { backgroundImage: `url(${getCustomImage()})` } : undefined}
          >
            <span className={getCustomImage() ? 'rounded-full bg-scrim px-2 text-white' : ''}>Your picture</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setCustomImage(file);
                // Leave "custom" first, so choosing a second picture also counts as a change.
                setPrefs({ background: 'none' });
                setTimeout(() => setPrefs({ background: 'custom' }));
              }}
            />
          </label>
        </div>
      </fieldset>
    </>
  );
}

function Choice({ label, image, selected, onClick }: { label: ReactNode; image?: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      style={image ? { backgroundImage: `url(${image})` } : undefined}
      className={cx(
        'relative flex h-20 items-end rounded-field bg-control bg-cover p-2 text-left text-sm',
        selected && 'inset-ring-3 inset-ring-accent',
      )}
    >
      <span className={image ? 'rounded-full bg-scrim px-2 text-white' : ''}>{label}</span>
    </button>
  );
}

function CaptionSettings() {
  const prefs = usePrefs();
  const known = LANGUAGES.some((l) => l.value === prefs.captionLanguage);
  return (
    <>
      <SelectField
        label="Language you speak"
        value={known ? prefs.captionLanguage : 'en-IN'}
        options={LANGUAGES}
        onChange={(captionLanguage) => setPrefs({ captionLanguage })}
      />
      <Switch
        label="Allow captions of my voice"
        detail="Your browser turns your speech into text. Chrome sends the sound to Google to do this."
        checked={prefs.speechAllowed ?? false}
        onChange={(speechAllowed) => setPrefs({ speechAllowed })}
      />
    </>
  );
}

const LOOKS: [Look, string, string][] = [
  ['auto', 'Same as my device', 'Changes when your phone or computer changes.'],
  ['light', 'Light', ''],
  ['dark', 'Dark', ''],
];

function LookSettings() {
  const { look } = usePrefs();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Colours</legend>
      {LOOKS.map(([value, label, detail]) => (
        <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-field px-3 py-2 hover:bg-control">
          <input type="radio" name="look" checked={look === value} onChange={() => setPrefs({ look: value })} className="size-5 shrink-0 accent-accent" />
          <span>
            <span className="block">{label}</span>
            {detail && <span className="block text-sm text-muted">{detail}</span>}
          </span>
        </label>
      ))}
      <p className="mt-3 px-3 text-sm text-muted">Calls are always dark, so faces stand out.</p>
    </fieldset>
  );
}
