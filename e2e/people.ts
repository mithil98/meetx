import { type Browser, type BrowserContextOptions, expect, type Page } from '@playwright/test';

type Options = BrowserContextOptions & { cameraOn?: boolean; micOn?: boolean };

/** Opens MeetX in a separate browser profile, like a different person would. */
export async function newPerson(browser: Browser, name: string, { cameraOn = true, micOn = true, ...options }: Options = {}) {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'], ...options });
  await context.addInitScript(
    (prefs) => (localStorage['meetx.prefs'] ??= JSON.stringify(prefs)),
    { name, cameraOn, micOn, sounds: false },
  );
  // Lets a test close the live connections and refuse new ones for a moment.
  await context.addInitScript(() => {
    const Real = window.WebSocket;
    const open = new Set<WebSocket>();
    let blockedUntil = 0;
    window.WebSocket = class extends Real {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(Date.now() < blockedUntil && String(url).includes('/rtc') ? 'ws://localhost:9' : url, protocols);
        if (String(url).includes('/rtc')) open.add(this);
      }
    };
    Object.assign(window, {
      dropCall: () => {
        blockedUntil = Date.now() + 3000;
        for (const socket of open) socket.close();
      },
    });
  });
  // The security policy of the server must not block anything that MeetX needs. Address 9 is the one from above.
  await context.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
      if (!blockedURI.includes('localhost:9')) throw new Error(`The security policy blocked ${violatedDirective} ${blockedURI}`);
    }),
  );
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    throw new Error(`${name}: ${error.message}`);
  });
  return page;
}

export const PASSWORD = 'blue kettle 42';

/** Makes an account and signs this browser in, without the form. login.spec.ts tests the form itself. */
export async function signUp(page: Page, name: string) {
  const email = `${name.split(' ')[0].toLowerCase()}-${crypto.randomUUID()}@example.com`;
  const answer = await page.request.post('/api/signup', { data: { name, email, password: PASSWORD } });
  expect(answer.status()).toBe(201);
  return email;
}

export const inCall = (page: Page) => expect(page.getByRole('group', { name: 'Call controls' })).toBeVisible({ timeout: 15_000 });

/** Starts a meeting. "open" lets everybody in without asking. */
export async function startMeeting(browser: Browser, name = 'Priya Nair', { open = true, ...options }: Options & { open?: boolean } = {}) {
  const host = await newPerson(browser, name, options);
  await signUp(host, name);
  await host.goto('/');
  await host.getByRole('button', { name: 'New meeting' }).click();
  await host.getByRole('button', { name: 'Join now' }).click();
  await inCall(host);
  if (open) {
    await openPanel(host, 'Host controls');
    await host.getByRole('radio', { name: /^Open/ }).check();
    await host.getByRole('button', { name: 'Close host controls' }).click();
  }
  return host;
}

export async function joinMeeting(browser: Browser, host: Page, name: string, options?: Options) {
  const guest = await newPerson(browser, name, options);
  await guest.goto(host.url());
  await guest.getByRole('button', { name: 'Join now' }).click();
  await inCall(guest);
  return guest;
}

/** The panel buttons are in the "More options" menu on phones. */
export async function openPanel(page: Page, name: 'People' | 'Chat' | 'Host controls' | 'Meeting details') {
  const button = page.getByRole('group', { name: 'Panels' }).getByRole('button', { name: new RegExp(`^${name}`) });
  if (await button.isVisible()) return button.click();
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

export const tile = (page: Page, name: string) => page.getByRole('main').getByRole('article', { name, exact: true });

/** The picture has a size and keeps moving, so real video arrives. */
export async function expectMovingVideo(page: Page, name: string) {
  const video = tile(page, name).locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  const frames = () => video.evaluate((v: HTMLVideoElement) => v.getVideoPlaybackQuality().totalVideoFrames);
  const before = await frames();
  await expect.poll(frames, { timeout: 10_000 }).toBeGreaterThan(before + 5);
}

/** Measures the sound that this person's browser plays from the others. */
export async function expectSound(page: Page) {
  const loudest = () =>
    page.evaluate(async () => {
      const players = [...document.querySelectorAll('audio')].filter((a) => a.srcObject && !a.paused && !a.muted);
      const audio = new AudioContext();
      await audio.resume();
      let peak = 0;
      const meters = players.map((player) => {
        const meter = audio.createAnalyser();
        audio.createMediaStreamSource(player.srcObject as MediaStream).connect(meter);
        return meter;
      });
      const samples = new Float32Array(2048);
      for (let i = 0; i < 60; i++) {
        for (const meter of meters) {
          meter.getFloatTimeDomainData(samples);
          for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        }
        await new Promise((done) => setTimeout(done, 30));
      }
      await audio.close();
      return peak;
    });
  await expect.poll(loudest, { timeout: 15_000 }).toBeGreaterThan(0.01);
}
