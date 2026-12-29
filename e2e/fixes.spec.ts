import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { inCall, joinMeeting, newPerson, startMeeting } from './people';

test('the microphone turns off when the window loses focus while Space is held', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { micOn: false, open: false });
  await host.locator('body').press('Escape');
  await host.keyboard.down('Space');
  await expect(host.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();
  // The browser sends "blur" when another window opens. Space is then released there, so this page never hears it.
  await host.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(host.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
});

test('a recording has the voice of a host who turns the microphone on later', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { micOn: false, cameraOn: false, open: false });
  // Chrome's test mode adds beeps to the sound of the tab. Remove that sound, so only the microphone is left.
  await host.evaluate(() => {
    const real = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getDisplayMedia = async (options) => new MediaStream((await real(options)).getVideoTracks());
  });
  await host.getByRole('button', { name: 'More options' }).click();
  await host.getByRole('button', { name: 'Record this meeting' }).click();
  await expect(host.getByText('You are recording')).toBeVisible();
  await host.getByRole('button', { name: 'Turn on microphone' }).click();
  await expect(host.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();
  // This setting restarts the microphone, like choosing another device does.
  await host.getByRole('button', { name: 'More options' }).click();
  await host.getByRole('button', { name: 'Settings', exact: true }).click();
  await host.getByRole('switch', { name: 'Reduce background noise' }).click();
  await host.getByRole('button', { name: 'Close', exact: true }).click();
  await host.waitForTimeout(4000); // The test microphone beeps once a second.
  const saved = host.waitForEvent('download');
  await host.getByRole('button', { name: 'More options' }).click();
  await host.getByRole('button', { name: 'Stop recording and save' }).click();
  const bytes = readFileSync(await (await saved).path()).toString('base64');
  const loudest = await host.evaluate(async (text) => {
    const data = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
    // A file without any sound cannot be decoded.
    const sound = await new AudioContext().decodeAudioData(data.buffer).catch(() => undefined);
    // Only the last two seconds, after the restart.
    return !sound ? 0 : sound.getChannelData(0).slice(-2 * sound.sampleRate).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
  }, bytes);
  expect(loudest).toBeGreaterThan(0.01);
});

test('a waiting guest survives a connection problem and a server restart', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { open: false });
  const guest = await newPerson(browser, 'Arjun Mehta');
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Ask to join' }).click();
  const waiting = guest.getByText('Waiting for the host to let you in');
  await expect(waiting).toBeVisible();

  let checks = 0;
  await guest.route('**/requests/*', async (route) => {
    checks++;
    if (checks === 1) return route.abort();
    // After a restart the server does not know the request any more.
    if (checks === 2) await guest.request.delete(route.request().url());
    return route.continue();
  });
  await expect.poll(() => checks, { timeout: 15_000 }).toBeGreaterThan(2);
  await expect(waiting).toBeVisible();
  // The host's page needs a moment to hear about the new request.
  await host.waitForResponse((answer) => answer.url().endsWith('/waiting'));
  await host.getByRole('button', { name: 'Admit', exact: true }).click();
  await inCall(guest);
});

test('a button pressed right after joining does not start a second microphone', async ({ browser }) => {
  const host = await newPerson(browser, 'Priya Nair');
  await host.addInitScript(() => {
    // A slow connection: publishing the camera and microphone takes longer.
    const real = RTCPeerConnection.prototype.setRemoteDescription;
    RTCPeerConnection.prototype.setRemoteDescription = async function (description) {
      await new Promise((done) => setTimeout(done, 1500));
      return real.call(this, description);
    };
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const asked: unknown[] = [];
    navigator.mediaDevices.getUserMedia = (options) => {
      asked.push(options);
      return ask(options);
    };
    Object.assign(window, { asked });
  });
  const asked = () => host.evaluate(() => (window as unknown as { asked: unknown[] }).asked.length);
  await host.goto('/');
  await host.getByRole('button', { name: 'New meeting' }).last().click();
  await expect(host.getByLabel('Your camera', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect.poll(asked).toBe(3); // One question for both, then the camera and the microphone.
  await host.waitForTimeout(500);
  await host.getByRole('button', { name: 'Join now' }).click();
  await inCall(host);
  await host.locator('body').press('Control+d');
  await expect(host.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
  await host.waitForTimeout(2500);
  await expect(host.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
  expect(await asked()).toBe(3);
});

test('the invite card hides by itself, and comes back when I am alone again', async ({ browser }) => {
  const host = await startMeeting(browser);
  const card = host.getByRole('region', { name: 'Invite people' });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Copy link' }).click();
  await expect(card).toHaveCount(0, { timeout: 12_000 });

  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  await guest.getByRole('button', { name: 'Leave meeting' }).click();
  await expect(card).toBeVisible();
});
