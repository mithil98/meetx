import { expect, test } from '@playwright/test';
import { inCall, joinMeeting, openPanel, startMeeting } from './people';

test('the host can share the link from the people panel at any time', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'] });
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  await openPanel(host, 'People');
  const add = host.getByRole('region', { name: 'Add people' });
  await expect(add).toContainText(host.url());
  await add.getByRole('button', { name: 'Copy link' }).click();
  expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(host.url());

  // "Share" gives the link to the share window of the computer or phone.
  await host.evaluate(() => {
    navigator.share = async (data) => void Object.assign(window, { shared: data?.url });
  });
  const share = add.getByRole('button', { name: 'Share' });
  if (await share.isVisible()) {
    await share.click();
    expect(await host.evaluate(() => (window as unknown as { shared: string }).shared)).toBe(host.url());
  }

  await openPanel(guest, 'People');
  await expect(guest.getByRole('heading', { name: 'People' })).toBeVisible();
  await expect(guest.getByRole('region', { name: 'Add people' })).toHaveCount(0);
});

test('a host can leave alone, and the others stay', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  await host.getByRole('button', { name: 'Leave meeting' }).click();
  await host.getByRole('button', { name: 'Leave, others can stay' }).click();
  await expect(host.getByRole('group', { name: 'Call controls' })).toHaveCount(0);
  await inCall(guest);
});
