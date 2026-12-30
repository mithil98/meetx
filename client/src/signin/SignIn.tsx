import { type FormEvent, useState } from 'react';
import { enter } from '../account';
import * as api from '../api';
import { go } from '../route';
import { Button } from '../ui/Button';
import { PasswordField, TextField } from '../ui/Fields';
import { useHeadingFocus } from '../ui/focus';
import { Logo } from '../ui/Logo';
import { GoogleButton } from './GoogleButton';
import { takeNews } from './news';
import { TileWall } from './TileWall';

/** The same rule as on the server, which has the last word. */
export const MIN_PASSWORD = 10;
const BROKEN_LINK = 'This link has no meeting code. Ask for the link again, or sign in and enter the code.';
const NO_GOOGLE = 'Google sign-in is not set up on this server yet. Use your email address instead.';

type SignInProps = {
  /** Is Google sign-in set up on this server? */
  google: boolean;
  /** The meeting that this person came from. */
  code?: string;
  /** Somebody opened a link that is not a meeting. */
  unknownPath?: boolean;
};

type Problems = { name?: string; email?: string; password?: string; form?: string };

/** The first page of MeetX: sign in, or make an account. */
export function SignIn({ google, code, unknownPath }: SignInProps) {
  useHeadingFocus();
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problems, setProblems] = useState<Problems>(() => ({ form: takeNews() || (unknownPath ? BROKEN_LINK : '') }));
  const [busy, setBusy] = useState(false);

  const title = isNew ? 'Create your account' : 'Sign in to MeetX';

  function change(set: (text: string) => void, field: keyof Problems) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setProblems({ ...problems, [field]: undefined, form: undefined });
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Problems = {};
    if (isNew && !name.trim()) found.name = 'Enter your name.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = 'Enter a full email address, such as name@example.com.';
    if (!password) found.password = 'Enter your password.';
    else if (isNew && password.length < MIN_PASSWORD) found.password = `Use at least ${MIN_PASSWORD} characters.`;
    setProblems(found);
    const form = event.currentTarget;
    const focus = (field: string) => form.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();
    const first = Object.keys(found)[0];
    if (first) return focus(first);

    setBusy(true);
    try {
      await enter(isNew ? api.signUp({ name, email, password }) : api.signIn({ email, password }));
    } catch (problem) {
      setProblems({ form: (problem as Error).message });
      setBusy(false);
      // 409: this address already has an account.
      focus(problem instanceof api.ApiError && problem.status === 409 ? 'email' : 'password');
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1500px] flex-col px-5 py-5 md:px-10">
      <title>{`${title} | MeetX`}</title>
      <header>
        <Logo />
      </header>

      <main className="grid flex-1 grid-cols-1 content-start gap-7 pt-6 md:gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:content-stretch lg:gap-16 lg:py-8">
        {/* Keeps its height when the form grows, so the tiles do not jump. */}
        <div className="max-lg:short:hidden lg:sticky lg:top-8 lg:order-2 lg:h-[calc(100dvh-8rem)] lg:min-h-100 lg:self-start">
          <TileWall you={(isNew && name.trim()) || email.trim()} />
        </div>

        <div className="mx-auto flex w-full max-w-md flex-col lg:my-auto">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-balance text-muted">
            {code
              ? 'Then you go straight to your meeting.'
              : 'Start meetings, plan them, and find them again on every device.'}
          </p>

          {problems.form && (
            <p role="alert" className="mt-5 rounded-field bg-danger-text/10 px-4 py-3 text-danger-text">
              {problems.form}
            </p>
          )}

          <GoogleButton ready={google} onNotReady={() => setProblems({ form: NO_GOOGLE })} next={code} className="mt-6">
            Continue with Google
          </GoogleButton>
          <p className="my-5 flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
            or
          </p>

          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            {isNew && (
              <TextField
                label="Your name"
                name="name"
                autoComplete="name"
                maxLength={60}
                value={name}
                error={problems.name}
                onChange={change(setName, 'name')}
              />
            )}
            <TextField
              label="Email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              error={problems.email}
              onChange={change(setEmail, 'email')}
            />
            <PasswordField
              // Password managers look at this when it appears, so each form gets its own field.
              key={isNew ? 'new' : 'current'}
              label="Password"
              name="password"
              autoComplete={isNew ? 'new-password' : 'current-password'}
              hint={isNew ? `At least ${MIN_PASSWORD} characters. A few words are easy to remember.` : undefined}
              value={password}
              error={problems.password}
              onChange={change(setPassword, 'password')}
            />
            <Button type="submit" disabled={busy} className="mt-2">
              {isNew ? (busy ? 'Creating your account…' : 'Create account') : busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-5 flex flex-wrap items-center gap-x-1 text-muted">
            {isNew ? 'You have an account?' : 'New to MeetX?'}
            <Button
              small
              look="text"
              className="px-2 text-base"
              onClick={() => {
                setIsNew(!isNew);
                setProblems({});
              }}
            >
              {isNew ? 'Sign in' : 'Create an account'}
            </Button>
          </p>
          {code ? (
            <Button look="quiet" className="mt-3 self-start" onClick={() => go(`/${code}`)}>
              Join without an account
            </Button>
          ) : (
            <p className="mt-1 text-sm text-muted">Invited to a meeting? Open its link. You do not need an account.</p>
          )}
        </div>
      </main>
    </div>
  );
}
