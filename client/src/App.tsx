import { lazy, Suspense } from 'react';
import { Home } from './home/Home';
import { findCode, usePath } from './route';
import { Toasts } from './ui/toasts';

// The video code is large, so it loads only when somebody opens a meeting.
const Meeting = lazy(() => import('./Meeting').then((file) => ({ default: file.Meeting })));

export function App() {
  const path = usePath();
  const code = path === '/' ? undefined : findCode(path);
  return (
    <>
      {/* The key starts a fresh page when the code changes. */}
      {code ? (
        <Suspense fallback={<p role="status" className="p-10 text-muted">Opening the meeting…</p>}>
          <Meeting key={code} code={code} />
        </Suspense>
      ) : (
        <Home unknownPath={path !== '/'} />
      )}
      <Toasts />
    </>
  );
}
