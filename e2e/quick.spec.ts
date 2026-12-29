import { expect, test } from '@playwright/test';
import { expectMovingVideo, inCall, joinMeeting, newPerson, openPanel, startMeeting } from './people';

test('somebody who joins before the preview is ready still has camera and microphone', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await newPerson(browser, 'Arjun Mehta');
  // Make the camera slow to start, like many real ones.
  await guest.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (options) => {
      await new Promise((done) => setTimeout(done, 1500));
      return real(options);
    };
  });
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);
  await expect(guest.getByRole('button', { name: 'Turn off microphone' })).toBeVisible({ timeout: 10_000 });
  await expectMovingVideo(host, 'Arjun Mehta');
});

test('the call comes back after the internet connection drops', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  // Closes the connection to the video server once, as a changed Wi-Fi network does.
  await guest.evaluate(() => (window as unknown as { dropCall: () => void }).dropCall());
  await expect(guest.getByText('Connection problem. Reconnecting…')).toBeVisible();
  await expect(guest.getByText('Connection problem. Reconnecting…')).toHaveCount(0, { timeout: 15_000 });
  await expectMovingVideo(guest, 'Priya Nair');
  await openPanel(guest, 'Chat');
  await guest.getByLabel('Message everyone').fill('I am back');
  await guest.keyboard.press('Enter');
  await expect(host.getByText('Arjun Mehta: I am back')).toBeVisible();
});
