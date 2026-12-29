import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

// Only runs with "npm run e2e:docker", after all other tests. See playwright.config.ts.
test('a meeting is still there after the app container is replaced', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New meeting' }).last().click();
  const lobby = page.getByRole('heading', { name: 'Ready to join?' });
  await expect(lobby).toBeVisible();
  const link = page.url();

  // Deletes the container and makes a new one. Only the volume keeps the meeting.
  execSync('docker compose up -d --force-recreate --no-deps app');

  // The app needs a moment to start, so try the link until it answers.
  await expect(() => page.goto(link)).toPass({ timeout: 20_000 });
  await expect(lobby).toBeVisible();
  await expect(page.getByText('This meeting did not open')).toHaveCount(0);
});
