import { go } from '../route';

export function Logo() {
  return (
    <a
      href="/"
      translate="no"
      className="inline-flex items-center gap-2.5 text-xl font-semibold tracking-tight"
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        go('/');
      }}
    >
      <img src="/icon.svg" alt="" width={26} height={26} />
      MeetX
    </a>
  );
}
