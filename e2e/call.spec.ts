import { expect, test } from '@playwright/test';
import { expectMovingVideo, expectSound, inCall, joinMeeting, newPerson, openPanel, startMeeting, tile } from './people';

test('a guest asks to join, the host admits them, and they see and hear each other', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { open: false });
  const guest = await newPerson(browser, 'Arjun Mehta');
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Ask to join' }).click();
  await expect(guest.getByText('Waiting for the host to let you in')).toBeVisible();
  await expect(host.getByText('Arjun Mehta wants to join')).toBeVisible({ timeout: 10_000 });
  await host.getByRole('button', { name: 'Admit', exact: true }).click();
  await inCall(guest);

  await expectMovingVideo(guest, 'Priya Nair');
  await expectMovingVideo(host, 'Arjun Mehta');
  await expectSound(guest);
  await expectSound(host);

  await guest.getByRole('button', { name: 'Turn off camera' }).click();
  await expect(tile(host, 'Arjun Mehta').locator('video')).toHaveCount(0);
  await guest.getByRole('button', { name: 'Turn off microphone' }).click();
  await expect(tile(host, 'Arjun Mehta').getByLabel('Muted')).toBeVisible();

  await guest.getByRole('button', { name: 'Leave meeting' }).click();
  await expect(guest.getByRole('heading', { name: 'You left the meeting' })).toBeVisible();
  await expect(host.getByText('You are the only one here')).toBeVisible();
});

test('the host can turn somebody away', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { open: false });
  const guest = await newPerson(browser, 'Dev Patel');
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Ask to join' }).click();
  await openPanel(host, 'People');
  await host.getByRole('button', { name: 'Deny Dev Patel' }).click({ timeout: 10_000 });
  await expect(guest.getByText('The host did not let you in. You can ask again.')).toBeVisible();
});

test('after a page refresh, a guest rejoins without asking and is not shown twice', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { open: false });
  const guest = await newPerson(browser, 'Arjun Mehta');
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Ask to join' }).click();
  await host.getByRole('button', { name: 'Admit', exact: true }).click({ timeout: 10_000 });
  await inCall(guest);
  await guest.reload();
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);
  await openPanel(host, 'People');
  await expect(host.getByRole('heading', { name: 'In the call (2)' })).toBeVisible();
});

test('the person who speaks is highlighted', async ({ browser }) => {
  const host = await startMeeting(browser, 'Priya Nair', { micOn: false });
  const guest = await newPerson(browser, 'Arjun Mehta');
  // The test microphone only beeps, so play a steady sound instead.
  await guest.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await real(options);
      if (!options?.audio) return stream;
      const audio = new AudioContext();
      const voice = new OscillatorNode(audio, { type: 'sawtooth', frequency: 180 });
      const output = audio.createMediaStreamDestination();
      voice.connect(output);
      voice.start();
      return new MediaStream([...stream.getVideoTracks(), ...output.stream.getAudioTracks()]);
    };
  });
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);
  await expect(tile(host, 'Arjun Mehta').locator('.animate-talk').first()).toBeAttached({ timeout: 10_000 });
});

test('chat, raised hands and reactions reach the others', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');

  await openPanel(host, 'Chat');
  await host.getByLabel('Message everyone').fill('Notes: https://example.com/notes');
  await host.keyboard.press('Enter');
  await guest.getByRole('button', { name: 'Open chat' }).click();
  await expect(guest.getByRole('link', { name: 'https://example.com/notes' })).toBeVisible();
  await guest.getByLabel('Message everyone').fill('<b>Thanks</b>');
  await guest.getByRole('button', { name: 'Send message' }).click();
  await expect(host.getByRole('log', { name: 'Messages' }).getByText('<b>Thanks</b>')).toBeVisible();

  await guest.getByRole('button', { name: 'Raise your hand' }).click();
  await expect(tile(host, 'Arjun Mehta').getByLabel('Hand raised')).toBeVisible();
  await guest.getByRole('button', { name: 'Send a reaction' }).click();
  await guest.getByRole('button', { name: 'React with 🎉' }).click();
  await expect(host.getByRole('log', { name: 'Reactions' }).getByText('🎉')).toBeVisible();
});

test('everybody sees a shared screen, and the meeting can be recorded', async ({ browser }) => {
  const host = await startMeeting(browser);
  const guest = await joinMeeting(browser, host, 'Arjun Mehta');
  await guest.getByRole('button', { name: 'Share your screen' }).click();
  await expect(guest.getByText('You are sharing your screen')).toBeVisible();
  await expectMovingVideo(host, 'Arjun Mehta, shared screen');
  await guest.getByRole('button', { name: 'Stop sharing', exact: true }).click();
  await expect(tile(host, 'Arjun Mehta, shared screen')).toHaveCount(0);

  await host.getByRole('button', { name: 'More options' }).click();
  await host.getByRole('button', { name: 'Record this meeting' }).click();
  await expect(guest.getByText('Priya Nair is recording', { exact: true })).toBeVisible();
  await host.waitForTimeout(2500);
  const saved = host.waitForEvent('download');
  await host.getByRole('button', { name: 'More options' }).click();
  await host.getByRole('button', { name: 'Stop recording and save' }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^meetx-.*\.(mp4|webm)$/);
  await file.saveAs('test-results/recording' + file.suggestedFilename().slice(-5).replace(/^[^.]*/, ''));
  await expect(guest.getByText('Priya Nair is recording', { exact: true })).toHaveCount(0);
});
