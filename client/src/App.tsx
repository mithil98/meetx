import { lazy, Suspense, useEffect } from 'react';
import { loadAccount, useAccount, watchAccount } from './account';
import { Home } from './home/Home';
import { findCode, go, usePath } from './route';
import { takeNews } from './signin/news';
import { SignIn } from './signin/SignIn';
import { Button } from './ui/Button';
import { Logo } from './ui/Logo';
import { showToast, Toasts } from './ui/toasts';

// The video code is large, so it loads only when somebody opens a meeting.
const Meeting = lazy(() => import('./Meeting').then((file) => ({ default: file.Meeting })));

export function App() {
  useEffect(() => {
    void loadAccount();
    return watchAccount();
  }, []);
  return (
    <>
      <Page />
      <Toasts />
    </>
  );
}

function Page() {
  const path = usePath();
  const account = useAccount();

  if (account.name === 'loading') return <Plain />;
  if (account.name === 'problem') {
    return (
      <Plain>
        <h1 className="text-3xl font-semibold tracking-tight">MeetX did not open</h1>
        <p role="alert" className="mt-3 text-lg text-muted">
          {account.text}
        </p>
        <Button className="mt-8" onClick={loadAccount}>
          Try again
        </Button>
      </Plain>
    );
  }

  // Guests open "/signin?code=…" from a meeting and go back to it afterwards. Google sign-in also ends here.
  if (path === '/signin') {
    const code = findCode(new URLSearchParams(location.search).get('code') ?? '');
    return account.me ? <GoTo path={code ? `/${code}` : '/'} /> : <SignIn code={code} google={account.google} />;
  }
  const code = path === '/' ? undefined : findCode(path);
  // The key starts a fresh page when the code changes.
  if (code) {
    return (
      <Suspense fallback={<Plain />}>
        <Meeting key={code} code={code} />
      </Suspense>
    );
  }
  const unknownPath = path !== '/';
  if (!account.me) return <SignIn google={account.google} unknownPath={unknownPath} />;
  // The key starts a fresh page for another account, so its open windows never show the first person.
  return <Home key={account.me.email} me={account.me} google={account.google} unknownPath={unknownPath} />;
}

function GoTo({ path }: { path: string }) {
  useEffect(() => {
    const news = takeNews();
    if (news) showToast(news, { id: 'news', seconds: 12 });
    go(path, { replace: true });
  }, [path]);
  return <Plain />;
}

/** A page with only the logo, while something loads or when it did not work. */
function Plain({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col px-5 py-5 md:px-10">
      <header>
        <Logo />
      </header>
      <main className="m-auto max-w-lg pb-24 text-center">
        {children ?? (
          <p role="status" className="sr-only">
            Loading
          </p>
        )}
      </main>
    </div>
  );
}
