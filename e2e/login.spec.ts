import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { inCall, newPerson, PASSWORD, signUp, startMeeting } from './people';

const newEmail = () => `priya-${crypto.randomUUID()}@example.com`;
const agenda = (page: Page) => page.getByRole('region', { name: 'Your meetings' });

test('people make an account, sign out, and sign in again', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to MeetX' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New meeting' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill('Priya Nair');
  await page.getByLabel('Email').fill('priya');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a full email address, such as name@example.com.')).toBeVisible();
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeFocused();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(agenda(page)).toContainText('No meetings yet');

  await page.getByRole('button', { name: 'Your account, Priya Nair' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('red kettle 42');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('This email and password do not match.');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(agenda(page)).toBeVisible();
  await page.reload();
  await expect(agenda(page)).toBeVisible();
});

test('guests join without an account, or sign in and come back to the meeting', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair');
  const guest = await newPerson(browser, 'Arjun Mehta');
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);

  // The meeting moves to the account as soon as the guest has one.
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Sign in' }).click();
  await guest.getByRole('button', { name: 'Create an account' }).click();
  await guest.getByLabel('Your name').fill('Arjun Mehta');
  await guest.getByLabel('Email').fill(newEmail());
  await guest.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await guest.getByRole('button', { name: 'Create account' }).click();
  await expect(guest.getByRole('button', { name: 'Join now' })).toBeVisible();
  expect(guest.url()).toBe(host.url());
  await guest.goto('/');
  await expect(agenda(guest).getByRole('list')).toContainText(host.url().split('/').at(-1)!);
  await expect(agenda(guest)).toContainText('1 person is in the call');
});

test('a meeting can be planned, changed, sent to a calendar and deleted', async ({ page }) => {
  await signUp(page, 'Priya Nair');
  await page.goto('/');
  await page.getByRole('button', { name: 'Schedule a meeting' }).click();
  await page.getByLabel('Title').fill('Budget, second round');
  const nextWeek = new Date(Date.now() + 7 * 24 * 3600_000).toLocaleDateString('en-CA');
  await page.getByLabel('Date').fill(nextWeek);
  await page.getByLabel('Start', { exact: true }).fill('14:30');
  await page.getByLabel('Length').selectOption('45 min');
  await page.getByRole('button', { name: 'Schedule', exact: true }).last().click();

  const invite = page.getByRole('dialog', { name: 'Your meeting is scheduled' });
  await expect(invite).toContainText('Budget, second round');
  const [file] = await Promise.all([page.waitForEvent('download'), invite.getByText('Calendar file').click()]);
  const event = await readFile(await file.path(), 'utf8');
  expect(event).toContain('SUMMARY:Budget\\, second round');
  const start = new Date(`${nextWeek}T14:30`).toISOString().replace(/[-:]|\.\d+/g, '');
  expect(event).toContain(`DTSTART:${start}`);
  await page.keyboard.press('Escape');

  const row = agenda(page).getByRole('listitem').filter({ hasText: 'Budget, second round' });
  await expect(row).toContainText('45 min');
  await row.getByRole('button', { name: /^Options/ }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Title').fill('Budget');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(agenda(page).getByRole('link', { name: 'Budget', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Options for Budget' }).click();
  await page.getByRole('button', { name: 'Delete meeting' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete meeting' }).click();
  await expect(agenda(page)).toContainText('No meetings yet');
});

test('the host stays the host on another device, and others only see their own list', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { open: false });
  const email = (await (await host.request.get('/api/me')).json()).me.email;

  const phone = await newPerson(browser, '');
  await phone.goto('/');
  await phone.getByLabel('Email').fill(email);
  await phone.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
  await phone.getByRole('link', { name: /^Join / }).click();
  await phone.getByRole('button', { name: 'Join now' }).click(); // Not "Ask to join".
  await inCall(phone);
  await expect(phone.getByRole('group', { name: 'Panels' }).getByRole('button', { name: 'Host controls' })).toBeVisible();

  const other = await newPerson(browser, 'Arjun Mehta');
  await signUp(other, 'Arjun Mehta');
  await other.goto('/');
  await expect(agenda(other)).toContainText('No meetings yet');
});

test('the Google button says so when Google is not set up', async ({ page }) => {
  await page.goto('/');
  const { google } = await (await page.request.get('/api/me')).json();
  test.skip(google, 'Google sign-in is set up on this server.');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await expect(page.getByRole('alert')).toContainText('Google sign-in is not set up on this server yet.');
});

test('a tab notices that another tab signed in as somebody else', async ({ page }) => {
  await signUp(page, 'Priya Nair');
  await page.goto('/');
  await page.getByRole('button', { name: 'Your account, Priya Nair' }).click();
  await page.getByRole('button', { name: 'Manage your account' }).click();

  const otherTab = await page.context().newPage();
  await signUp(otherTab, 'Arjun Mehta');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button', { name: 'Your account, Arjun Mehta' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0); // It would change the account of Arjun.

  await otherTab.request.post('/api/logout');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Sign in to MeetX' })).toBeVisible();
});

test('windows keep typed text, show messages, and give the focus back', async ({ page }) => {
  await signUp(page, 'Priya Nair');
  await page.goto('/');
  const more = page.getByRole('button', { name: 'More ways to start' });
  const choose = async (name: string) => {
    await more.click();
    await page.getByRole('group', { name: 'More ways to start' }).getByRole('button', { name }).click();
  };

  // Selecting the title with the mouse may end outside the window.
  await choose('Schedule a meeting');
  const title = page.getByLabel('Title');
  await title.fill('Thesis talk');
  const box = (await title.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(4, box.y + 10);
  await page.mouse.up();
  await expect(title).toHaveValue('Thesis talk');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(more).toBeFocused();

  await choose('Schedule a meeting');
  await page.mouse.click(4, 4);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await choose('Create a link for later');
  const invite = page.getByRole('dialog', { name: 'Your link is ready' });
  await invite.getByRole('button', { name: 'Copy only the link' }).click();
  await expect(invite.getByRole('status')).toContainText(/Meeting link copied|Copy this/);
});
