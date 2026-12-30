import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { signUp } from './people';

// Only runs with "npm run e2e:docker", after all other tests. See playwright.config.ts.
test('a meeting and its host are still there after the app container is replaced', async ({ page }) => {
  const email = await signUp(page, 'Priya Nair');
  await page.goto('/');
  await page.getByRole('button', { name: 'New meeting' }).click();
  const lobby = page.getByRole('heading', { name: 'Ready to join?' });
  await expect(lobby).toBeVisible();
  const link = page.url();

  // Deletes the container and makes a new one. Only the volume keeps the meeting.
  execSync('docker compose up -d --force-recreate --no-deps app');

  // The app needs a moment to start, so try the link until it answers.
  await expect(async () => expect((await page.goto(link))?.ok()).toBe(true)).toPass({ timeout: 20_000 });
  await expect(lobby).toBeVisible();
  await expect(page.getByText('This meeting did not open')).toHaveCount(0);
  await expect(page.getByText(email)).toBeVisible();
});
