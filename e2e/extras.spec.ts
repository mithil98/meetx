import { expect, type Page, test } from '@playwright/test';
import { expectMovingVideo, inCall, joinMeeting, newPerson, signUp, startMeeting, tile } from './people';

test('captions ask first, then show what a person says to everybody who wants captions', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await newPerson(browser, 'Arjun Mehta');
  // Replaces the browser's speech service, so the test sends no sound to Google.
  await guest.addInitScript(() => {
    class FakeSpeech {
      onresult = (_: unknown) => {};
      onend = () => {};
      start() {
        const say = (text: string, isFinal: boolean) =>
          this.onresult({ resultIndex: 0, results: [{ isFinal, 0: { transcript: text } }] });
        setTimeout(() => say('good', false), 200);
        setTimeout(() => say('good morning everyone', true), 500);
      }
      stop() {}
    }
    Object.assign(window, { SpeechRecognition: FakeSpeech, webkitSpeechRecognition: FakeSpeech });
  });
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);

  await host.getByRole('button', { name: 'Turn on captions' }).click();
  await expect(guest.getByText('Chrome sends the sound to Google.')).toBeVisible();
  await expect(host.getByRole('log', { name: 'Captions' })).not.toContainText('good');
  await guest.getByRole('button', { name: 'Allow' }).click();
  await expect(host.getByRole('log', { name: 'Captions' })).toContainText('good morning everyone');
  await expect(guest.getByRole('log', { name: 'Captions' })).toHaveCount(0);
});

/** Average colour of the visible picture, to notice that the background effect changed it. */
const colour = (page: Page) =>
  page.getByLabel('Your camera', { exact: true }).evaluate((video: HTMLVideoElement) => {
    const canvas = new OffscreenCanvas(1, 1);
    const draw = canvas.getContext('2d')!;
    draw.drawImage(video, 0, 0, 1, 1);
    return [...draw.getImageData(0, 0, 1, 1).data].join();
  });

test('a background picture replaces the room before and during the call', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await newPerson(browser, 'Arjun Mehta');
  await guest.goto(host.url());
  await expect(guest.getByLabel('Your camera', { exact: true })).toBeVisible();
  await guest.getByRole('button', { name: 'Audio and video settings' }).click();
  await guest.getByRole('button', { name: 'Video', exact: true }).click();
  const before = await colour(guest);
  await guest.getByRole('button', { name: 'Clay studio' }).click();
  await expect.poll(() => colour(guest), { timeout: 20_000 }).not.toBe(before);
  const red = async () => Number((await colour(guest)).split(',')[0]);
  await expect.poll(red, { timeout: 10_000 }).toBeGreaterThan(60); // The test picture is pure green.
  await guest.getByRole('button', { name: 'Close' }).click();
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);
  await expectMovingVideo(host, 'Arjun Mehta');
});

test('the camera can be turned off and on again, also from the small window', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  await guest.getByRole('button', { name: 'More options' }).click();
  const opened = guest.context().waitForEvent('page');
  await guest.getByRole('button', { name: 'Open in a small window' }).click();
  const small = await opened;
  await small.getByRole('button', { name: 'Turn off camera' }).click();
  await expect(tile(host, 'Arjun Mehta').locator('video')).toHaveCount(0);
  await small.getByRole('button', { name: 'Turn on camera' }).click();
  await expectMovingVideo(host, 'Arjun Mehta');
});

test('the background can be blurred before the call', async ({ browser }) => {
  const page = await newPerson(browser, 'Priya Nair');
  await signUp(page, 'Priya Nair');
  await page.goto('/');
  await page.getByRole('button', { name: 'New meeting' }).click();
  /** How much neighbouring pixels of my own picture differ. Blur makes this smaller. */
  const sharpness = () =>
    page.evaluate(() => {
      const video = [...document.querySelectorAll('video')].find((one) => one.videoWidth > 0);
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
      const pen = canvas.getContext('2d')!;
      if (!video) return 0;
      pen.drawImage(video, 0, 0, 320, 180);
      const { data } = pen.getImageData(0, 0, 320, 180);
      let sum = 0;
      for (let i = 4; i < data.length; i += 4) sum += Math.abs(data[i]! - data[i - 4]!);
      return sum;
    });
  await expect.poll(sharpness).toBeGreaterThan(0);
  const before = await sharpness();
  await page.getByRole('button', { name: 'Audio and video settings' }).click();
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByRole('button', { name: 'Strong blur' }).click();
  await expect.poll(sharpness, { timeout: 15_000 }).toBeLessThan(before * 0.8);
});
