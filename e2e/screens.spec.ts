import { expect, type Page, test } from '@playwright/test';
import { joinMeeting, openPanel, signUp, startMeeting, tile } from './people';

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 780, height: 360 },
  { width: 820, height: 1180 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

/** Nothing may be wider than the screen, and every visible button must be inside it. */
async function expectFits(page: Page) {
  const problems = await page.evaluate(() => {
    const found = document.documentElement.scrollWidth > innerWidth ? ['page is too wide'] : [];
    for (const button of document.querySelectorAll('footer button, header button')) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight) found.push(button.getAttribute('aria-label') ?? 'button');
    }
    return found;
  });
  expect(problems).toEqual([]);
}

test('a call with four people fits on every screen', async ({ browser }) => {
  const host = await startMeeting(browser);
  await Promise.all([
    joinMeeting(browser, host, 'Arjun Mehta', { cameraOn: false }),
    joinMeeting(browser, host, 'Sara Khan', { cameraOn: false }),
    joinMeeting(browser, host, 'Dev Patel', { cameraOn: false }),
  ]);
  for (const size of SIZES) {
    await host.setViewportSize(size);
    await expect(host.getByRole('main').getByRole('article')).toHaveCount(4);
    await expectFits(host);
    await openPanel(host, 'Chat');
    await expect(host.getByLabel('Message everyone')).toBeInViewport();
    await expectFits(host);
    await host.getByRole('button', { name: 'Close chat' }).click();
    await host.getByRole('button', { name: 'Leave meeting' }).click();
    await expect(host.getByRole('button', { name: 'End the meeting for everyone' })).toBeInViewport({ ratio: 1 });
    await host.keyboard.press('Escape');
  }
  await host.setViewportSize({ width: 1280, height: 720 });
  await tile(host, 'Sara Khan').hover();
  await host.getByRole('button', { name: 'Pin Sara Khan' }).click();
  const large = await tile(host, 'Sara Khan').boundingBox();
  const small = await tile(host, 'Dev Patel').boundingBox();
  expect(large!.width).toBeGreaterThan(small!.width * 3);
});

test('keyboard shortcuts work', async ({ browser }) => {
  const host = await startMeeting(browser);
  // The camera and microphone can start a moment after the buttons appear.
  await expect(host.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();
  await expect(host.getByRole('button', { name: 'Turn off camera' })).toBeVisible();
  await host.locator('body').press('Control+d');
  await expect(host.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
  await host.keyboard.down('Space');
  await expect(host.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();
  await host.keyboard.up('Space');
  await expect(host.getByRole('button', { name: 'Turn on microphone' })).toBeVisible();
  await host.locator('body').press('Control+e');
  await expect(host.getByRole('button', { name: 'Turn on camera' })).toBeVisible();
  await host.locator('body').press('Control+Alt+c');
  await expect(host.getByLabel('Message everyone')).toBeVisible();
});

test('home explains a wrong code', async ({ page }) => {
  await signUp(page, 'Priya Nair');
  await page.goto('/');
  await page.getByLabel('Join with a code or link').fill('hello');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByText('Enter a code such as abc-defg-hij, or paste the meeting link.')).toBeVisible();
  await page.goto('/zzz-zzzz-zzz');
  await expect(page.getByRole('heading', { name: 'This meeting did not open' })).toBeVisible();
});
