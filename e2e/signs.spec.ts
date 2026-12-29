// Real sign language recognition: the camera shows real signers, and the real model reads them.
import { expect, type Page, test } from '@playwright/test';
import config from '../playwright.config';
import { film, makeFilm } from './film';
import { inCall, joinMeeting, openPanel, startMeeting } from './people';

test.use({ launchOptions: { args: [...config.use!.launchOptions!.args!, `--use-file-for-fake-video-capture=${film}`] } });
// One after another, for the same reason as in playwright.config.ts.
test.describe.configure({ mode: 'default', timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const reason = await makeFilm();
  if (reason) console.warn(`Sign language tests skipped. ${reason}`);
  test.skip(reason !== undefined, reason);
});

// Open pages go on recognising signs, and seven of them are too much for one computer.
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const captions = (page: Page) => page.getByRole('log', { name: 'Captions' });
const panel = (page: Page) => page.getByRole('complementary', { name: 'Sign language' });
const mySwitch = (page: Page, name: string) => panel(page).getByRole('switch', { name });
const SENTENCE = /Hello, how are you/;
const slow = { timeout: 45_000 };

/** Remembers every camera stream, so a test can see that it really stopped. */
async function watchCameras(page: Page) {
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const streams: MediaStream[] = [];
    navigator.mediaDevices.getUserMedia = async (wish) => {
      const stream = await open(wish);
      streams.push(stream);
      return stream;
    };
    Object.assign(window, { liveCameras: () => streams.filter((s) => s.getVideoTracks().some((t) => t.readyState === 'live')).length });
  });
  return () => page.evaluate(() => (window as unknown as { liveCameras: () => number }).liveCameras());
}

async function recognise(page: Page) {
  await page.getByRole('button', { name: 'Sign Language Translation' }).click();
  await mySwitch(page, 'Recognise my signs').check();
}

test('a guest signs a sentence, first in private and then for everybody, and a host can turn it off', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair');
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  const cameras = await watchCameras(guest);
  await recognise(guest);
  await expect(captions(guest)).toContainText('You (only you see this)', slow);
  await expect(captions(guest)).toContainText(SENTENCE, slow);
  await expect(host.getByText('Sign language', { exact: true })).toHaveCount(0);
  await expect(captions(host)).toHaveCount(0);

  await mySwitch(guest, 'Share my captions').check();
  await expect(captions(host)).toContainText('Arjun Mehta', slow);
  await expect(captions(host)).toContainText(SENTENCE, slow);
  // A held sign or an update of the sentence must not repeat a word.
  await expect(captions(host)).not.toContainText(/hello,? hello|how are you how are you/i);

  await openPanel(host, 'People');
  await host.getByRole('button', { name: 'Options for Arjun Mehta' }).click();
  await host.getByRole('button', { name: 'Turn off sign captions' }).click();
  await expect(guest.getByText('A host turned off your sign language captions.')).toBeVisible();
  await expect(mySwitch(guest, 'Share my captions')).toBeDisabled();
  await expect(captions(host)).toHaveCount(0);
  // Only sharing is off. The guest still reads the own words.
  await expect(captions(guest)).toContainText('You (only you see this)', slow);

  expect(await cameras()).toBe(1);
  await mySwitch(guest, 'Recognise my signs').uncheck();
  await expect.poll(cameras).toBe(0);
  await expect(captions(guest)).toHaveCount(0);
  await inCall(guest);
});

test('host and guest share at the same time, and the host can hide sign captions for the whole meeting', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair');
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  for (const page of [host, guest]) {
    await recognise(page);
    await mySwitch(page, 'Share my captions').check();
  }
  await expect(captions(guest)).toContainText('Priya Nair', slow);
  await expect(captions(host)).toContainText('Arjun Mehta', slow);
  const shared = panel(host).getByRole('region', { name: 'Shared sign captions' });
  await expect(shared).toContainText('Arjun Mehta');
  await expect(shared).toContainText('You');

  await openPanel(host, 'Host controls');
  await host.getByRole('switch', { name: 'Show sign language captions' }).uncheck();
  await expect(guest.getByText('A host turned off your sign language captions.')).toBeVisible();
  await expect(captions(guest)).not.toContainText('Priya Nair');
  await expect(captions(host)).not.toContainText('Arjun Mehta');
});

test('leaving and ending the meeting stop the camera, and the others see no error', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair');
  const [arjun, sara] = [await joinMeeting(browser, host, 'Arjun Mehta'), await joinMeeting(browser, host, 'Sara Khan')];
  await recognise(arjun);
  await mySwitch(arjun, 'Share my captions').check();
  await expect(captions(host)).toContainText('Arjun Mehta', slow);
  await arjun.context().close();
  await expect(captions(host)).toHaveCount(0, { timeout: 30_000 });
  await inCall(host);

  const cameras = await watchCameras(sara);
  await recognise(sara);
  await expect.poll(cameras).toBe(1);
  await host.getByRole('button', { name: 'Leave meeting' }).click();
  await host.getByRole('button', { name: 'End the meeting for everyone' }).click();
  await expect(sara.getByRole('group', { name: 'Call controls' })).toHaveCount(0);
  await expect.poll(cameras).toBe(0);
});

test('a blocked camera gives a clear message, and the call goes on', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair');
  await host.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await host.getByRole('button', { name: 'Sign Language Translation' }).click();
  await mySwitch(host, 'Recognise my signs').click();
  await expect(panel(host).getByRole('status')).toHaveText('Your camera is blocked. Allow it from the icon in the address bar.');
  await expect(mySwitch(host, 'Recognise my signs')).not.toBeChecked();
  await inCall(host);
});
