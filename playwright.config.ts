import { defineConfig } from '@playwright/test';

// npm tells us which command was used. "VAR=x command" does not work in the Windows command prompt.
const docker = process.env.npm_lifecycle_event === 'e2e:docker';

// Runs real calls in Chrome with a fake camera and microphone (a moving test picture and beeps).
export default defineConfig({
  testDir: 'e2e',
  workers: 3,
  fullyParallel: true,
  timeout: 45_000,
  reporter: 'line',
  projects: [
    { name: 'calls', testIgnore: ['docker.spec.ts', 'signs.spec.ts'] },
    // Reading signs keeps the processor busy, and other tests measure moving video. To run it alone, add: --project=signs --no-deps
    { name: 'signs', testMatch: 'signs.spec.ts', dependencies: ['calls'] },
    // Restarts the app, so it waits until all calls are finished.
    ...(docker ? [{ name: 'restart', testMatch: 'docker.spec.ts', dependencies: ['calls', 'signs'] }] : []),
  ],
  use: {
    baseURL: process.env.MEETX_URL ?? (docker ? 'http://localhost:3001' : 'http://localhost:5173'),
    channel: 'chrome',
    permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'],
    screenshot: 'only-on-failure',
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--auto-accept-this-tab-capture',
        // Chrome's separate process for the fake camera sometimes crashes when many tests run.
        '--enable-features=RunVideoCaptureServiceInBrowserProcess',
      ],
    },
  },
  // The containers already run in Docker mode, and MEETX_URL is a copy that runs too, so there is nothing to start.
  webServer: docker || process.env.MEETX_URL ? undefined : { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60_000 },
});
