import { useState } from 'react';
import type { Me } from '../../../shared/types';
import { signOut } from '../account';
import { Avatar } from '../ui/Avatar';
import { SignOut, UserCircle } from '../ui/icons';
import { MenuItem, Popover } from '../ui/Popover';
import { run } from '../ui/toasts';
import { AccountDialog } from './AccountDialog';

export function AccountMenu({ me, google }: { me: Me; google: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Popover
        label="Your account"
        className="w-72"
        opener={(props) => (
          <button type="button" aria-label={`Your account, ${me.name}`} title="Your account" className="rounded-full transition-[scale] active:scale-95" {...props}>
            <Avatar name={me.name} picture={me.picture} className="size-10 text-sm" />
          </button>
        )}
      >
        <div className="flex items-center gap-3 px-3 pt-2 pb-3">
          <Avatar name={me.name} picture={me.picture} className="size-11" />
          <p className="min-w-0">
            <span className="block truncate font-medium">{me.name}</span>
            <span className="block truncate text-sm text-muted">{me.email}</span>
          </p>
        </div>
        <MenuItem icon={<UserCircle size={20} />} onClick={() => setOpen(true)}>
          Manage your account
        </MenuItem>
        <MenuItem icon={<SignOut size={20} />} onClick={() => run(signOut())}>
          Sign out
        </MenuItem>
      </Popover>
      {open && <AccountDialog me={me} google={google} onClose={() => setOpen(false)} />}
    </>
  );
}
