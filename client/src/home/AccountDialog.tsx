import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { Me } from '../../../shared/types';
import { setMe, signedOut } from '../account';
import * as api from '../api';
import { MIN_PASSWORD } from '../signin/SignIn';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { PasswordField, TextField } from '../ui/Fields';
import { showToast } from '../ui/toasts';

export function AccountDialog({ me, google, onClose }: { me: Me; google: boolean; onClose: () => void }) {
  return (
    <Dialog title="Your account" onClose={onClose}>
      <div className="flex flex-col gap-7">
        <div className="flex items-center gap-4">
          <Avatar name={me.name} picture={me.picture} className="size-16 text-xl" />
          <p className="min-w-0">
            <span className="block truncate text-lg font-medium">{me.name}</span>
            <span className="block truncate text-muted">{me.email}</span>
          </p>
        </div>

        <NameForm me={me} />

        <Fold title={me.hasGoogle ? 'Disconnect Google' : 'Connect Google'}>
          <GoogleForm me={me} google={google} />
        </Fold>
        <Fold title={me.hasPassword ? 'Change password' : 'Set a password'}>
          <PasswordForm me={me} />
        </Fold>
        <Fold title="Delete account" danger>
          <DeleteForm me={me} />
        </Fold>
      </div>
    </Dialog>
  );
}

/** Less important things stay folded. The browser opens and closes this by itself. */
function Fold({ title, danger, children }: { title: string; danger?: boolean; children: ReactNode }) {
  return (
    <details className="-mt-2 border-t border-line pt-3">
      <summary className={danger ? 'py-1.5 font-medium text-danger-text' : 'py-1.5 font-medium'}>{title}</summary>
      <div className="pt-3 pb-1">{children}</div>
    </details>
  );
}

/** Sends a form and remembers its error. */
function useForm(send: () => Promise<void>) {
  const [error, setError] = useState('');
  /** The server says that the password is wrong. */
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // The field with the mistake gets the focus.
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLInputElement>('[aria-invalid]')?.focus();
  }, [error]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.current = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      await send();
    } catch (problem) {
      setError((problem as Error).message);
      setRefused(problem instanceof api.ApiError && problem.status === 403);
    }
    setBusy(false);
  }
  return { error, refused, busy, onSubmit };
}

function NameForm({ me }: { me: Me }) {
  const [name, setName] = useState(me.name);
  const { error, busy, onSubmit } = useForm(async () => {
    setMe(await api.rename(name));
    showToast('Your name is saved. Meetings you join from now on show it.');
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex items-start gap-2">
      <TextField
        label="Name that others see"
        name="name"
        autoComplete="name"
        maxLength={60}
        value={name}
        error={error}
        onChange={(event) => setName(event.target.value)}
        className="min-w-0 flex-1"
      />
      <Button type="submit" look="quiet" className="mt-7" disabled={busy || name.trim() === me.name}>
        Save
      </Button>
    </form>
  );
}

function PasswordForm({ me }: { me: Me }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const { error, refused, busy, onSubmit } = useForm(async () => {
    setMe(await api.changePassword({ current, new: password }));
    setCurrent('');
    setPassword('');
    showToast('Your password is saved. Other browsers are signed out.');
  });
  const wrongCurrent = me.hasPassword && refused;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {/* Password managers save the new password for this address. */}
      <input type="email" name="email" autoComplete="username" value={me.email} readOnly hidden />
      {me.hasPassword && (
        <PasswordField label="Current password" name="current" autoComplete="current-password" value={current} error={wrongCurrent ? error : ''} onChange={(event) => setCurrent(event.target.value)} />
      )}
      <PasswordField
        label="New password"
        name="new"
        autoComplete="new-password"
        hint={`At least ${MIN_PASSWORD} characters.`}
        value={password}
        error={wrongCurrent ? '' : error}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button type="submit" className="self-start" disabled={busy}>
        Save password
      </Button>
    </form>
  );
}

function GoogleForm({ me, google }: { me: Me; google: boolean }) {
  const [password, setPassword] = useState('');
  const { error, busy, onSubmit } = useForm(async () => {
    if (!me.hasGoogle) {
      location.href = (await api.connectGoogle(password)).address;
      return;
    }
    setMe(await api.disconnectGoogle(password));
    showToast('Google is disconnected. Other browsers are signed out.');
  });
  if (!me.hasPassword) return <p className="text-muted">Google is your only way to sign in. Set a password first.</p>;
  if (!me.hasGoogle && !google) return <p className="text-muted">Google sign-in is not set up on this server yet.</p>;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-muted">
        {me.hasGoogle
          ? 'After this, you can sign in only with your email address and password.'
          : 'After this, you can also sign in with Google. Next, you choose your Google account.'}
      </p>
      <PasswordField label="Your password" name="password" autoComplete="current-password" value={password} error={error} onChange={(event) => setPassword(event.target.value)} />
      <Button type="submit" look="quiet" className="self-start" disabled={busy}>
        {me.hasGoogle ? 'Disconnect Google' : 'Connect Google'}
      </Button>
    </form>
  );
}

function DeleteForm({ me }: { me: Me }) {
  const [password, setPassword] = useState('');
  const { error, busy, onSubmit } = useForm(async () => {
    await api.deleteAccount(me.hasPassword ? password : undefined);
    showToast('Your account is deleted.');
    signedOut();
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-muted">
        This deletes your account and every meeting you host. Their links stop working. Nobody can undo this.
      </p>
      {me.hasPassword ? (
        <PasswordField label="Your password" name="password" autoComplete="current-password" value={password} error={error} onChange={(event) => setPassword(event.target.value)} />
      ) : (
        error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )
      )}
      <Button type="submit" look="danger" className="self-start" disabled={busy}>
        Delete my account
      </Button>
    </form>
  );
}
