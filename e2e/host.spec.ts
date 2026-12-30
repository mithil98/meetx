import { expect, test } from '@playwright/test';
import { inCall, joinMeeting, newPerson, openPanel, startMeeting, tile } from './people';

test('a host can mute, lower a hand and turn features off', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  await guest.getByRole('button', { name: 'Raise your hand' }).click();
  await openPanel(host, 'People');

  await host.getByRole('button', { name: "Lower Arjun Mehta's hand" }).click();
  await expect(guest.getByRole('button', { name: 'Raise your hand' })).toBeVisible();

  await guest.waitForTimeout(1600); // The app ignores mutes just after my own click.
  await host.getByRole('complementary').getByRole('button', { name: 'Mute Arjun Mehta' }).click();
  await expect(guest.getByText('A host muted you.')).toBeVisible();
  await guest.getByRole('button', { name: 'Turn on microphone' }).click();
  await expect(guest.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();

  await openPanel(host, 'Host controls');
  await host.getByRole('switch', { name: 'Turn on their microphone' }).click();
  await expect(guest.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
  await guest.getByRole('button', { name: 'Turn on microphone' }).click();
  await expect(guest.getByText('The host has turned off microphones.')).toBeVisible();
  await expect(host.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();

  await host.getByRole('switch', { name: 'Send chat messages' }).click();
  await openPanel(guest, 'Chat');
  await expect(guest.getByText('The host has turned off chat.')).toBeVisible();
});

test('a removed person cannot come back with the old pass', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await newPerson(browser, 'Dev Patel');
  let oldPass = '';
  guest.on('response', async (response) => {
    if (response.url().endsWith('/join')) oldPass = await response.text();
  });
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);

  await openPanel(host, 'People');
  await host.getByRole('button', { name: 'Options for Dev Patel' }).click();
  await host.getByRole('button', { name: 'Remove from the call' }).click();
  await expect(guest.getByRole('heading', { name: 'You were removed' })).toBeVisible();
  expect(oldPass).toContain('"token"');

  // This meeting was open. Now even somebody "new" has to ask.
  await expect(host.getByText('From now on, new people have to ask to join.')).toBeVisible();
  const again = await newPerson(browser, 'Dev again');
  await again.goto(host.url());
  await again.getByRole('button', { name: 'Ask to join' }).click();
  await expect(host.getByText('Dev again wants to join')).toBeVisible();

  // Pretend the server gave the old pass again. The video server must refuse it.
  await guest.route('**/join', (route) => route.fulfill({ contentType: 'application/json', body: oldPass }));
  await guest.goto(host.url());
  await guest.getByRole('button', { name: /^(Join now|Ask to join)$/ }).click();
  await expect(guest.getByRole('heading', { name: 'The connection was lost' })).toBeVisible({ timeout: 20_000 });
  await expect(tile(host, 'Dev Patel')).toHaveCount(0);
});

test('a second host gets host controls, a locked meeting refuses new people, and end is for everyone', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Sara Khan');
  await expect(guest.getByRole('button', { name: 'Host controls' })).toHaveCount(0);
  await openPanel(host, 'People');
  await host.getByRole('button', { name: 'Options for Sara Khan' }).click();
  await host.getByRole('button', { name: 'Make a host' }).click();

  await openPanel(guest, 'Host controls');
  await guest.getByRole('radio', { name: /^Locked/ }).check();
  const late = await newPerson(browser, 'Dev Patel');
  await late.goto(host.url());
  await late.getByRole('button', { name: /^(Join now|Ask to join)$/ }).click();
  await expect(late.getByText('The host has locked this meeting.')).toBeVisible();

  await guest.getByRole('button', { name: 'Leave meeting' }).click();
  await guest.getByRole('button', { name: 'End the meeting for everyone' }).click();
  for (const page of [host, guest]) await expect(page.getByRole('heading', { name: 'The meeting has ended' })).toBeVisible();
});
