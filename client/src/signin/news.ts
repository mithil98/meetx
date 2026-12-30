// After Google sign-in, the server adds one word to the address of the page. These are the sentences for it.
const SENTENCES: Record<string, string> = {
  'google-off': 'Google sign-in is not set up on this server yet. Use your email address instead.',
  'google-late': 'That sign-in was no longer valid. Try again.',
  'google-stopped': 'You did not finish signing in with Google.',
  'google-failed': 'Signing in with Google did not work. Try again, or use your email address.',
  'google-email': 'Google has not confirmed that this email address is yours, so MeetX cannot use it.',
  'google-password-first':
    'This email address already has an account with a password. Sign in with the password, then connect Google in your account.',
  'google-taken': 'That Google account already belongs to another MeetX account.',
  'google-linked': 'Google is connected. You can now sign in with it. Other browsers are signed out.',
  'google-replaced-password':
    'Your account now uses Google. For your safety, its old password no longer works. You can set a new one in your account.',
};

/** Reads the news once and removes it from the address, so a refresh does not repeat it. */
export function takeNews(): string {
  const address = new URL(location.href);
  const sentence = SENTENCES[address.searchParams.get('news') ?? ''] ?? '';
  if (sentence) {
    address.searchParams.delete('news');
    history.replaceState(null, '', address);
  }
  return sentence;
}
