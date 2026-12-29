import { expect, type Locator, test } from '@playwright/test';
import { startMeeting } from './people';

/** Counts Motion's movements on an element. CSS animations and transitions are not counted. */
const movements = (element: Locator) =>
  element.evaluate(
    (node) => node.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)).length,
  );

test('the tiles on the home page join, speak and answer the mouse', async ({ page }) => {
  await page.goto('/');
  const wall = page.getByRole('button', { name: 'New meeting' }).first().locator('..'); // The empty seat.
  const lastLetter = wall.getByText('X', { exact: true }).locator('..');
  const ring = lastLetter.locator('> span').last();
  await expect.poll(() => movements(wall)).toBeGreaterThan(0);
  // X speaks last, for only half a second, so wait for the change itself.
  await ring.evaluate(
    (node) => new Promise<void>((spoke) => new MutationObserver(() => node.classList.contains('opacity-0') || spoke()).observe(node, { attributes: true })),
  );
  await expect(ring).toHaveCSS('opacity', '0');
  await expect.poll(() => movements(wall)).toBe(0);
  await expect(lastLetter).toHaveCSS('opacity', '1');
  await lastLetter.hover();
  await expect(ring).toHaveCSS('opacity', '1');
});

test('icons move when their button is pointed at or reached with the keyboard, and when they change', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { open: false });
  const chat = host.getByRole('group', { name: 'Panels' }).getByRole('button', { name: /^Chat/ });
  await expect.poll(() => movements(chat)).toBe(0);
  await chat.hover();
  expect(await movements(chat)).toBeGreaterThan(0);
  await expect.poll(() => movements(chat)).toBe(0);
  await host.mouse.move(0, 0);
  await host.keyboard.press('Tab');
  await chat.focus();
  expect(await movements(chat)).toBeGreaterThan(0);

  await host.locator('body').press('Control+d');
  const mic = host.getByRole('button', { name: 'Turn on microphone' });
  await expect(mic).toBeVisible();
  expect(await movements(mic)).toBeGreaterThan(0);
});

test('nothing moves for people who asked for less movement', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  const start = page.getByRole('button', { name: 'New meeting' }).first();
  await expect(start).toHaveCSS('opacity', '1');
  await start.hover();
  expect(await movements(page.locator('body'))).toBe(0);
});
