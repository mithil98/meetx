// Starts the LiveKit video server. The first run downloads it. env.mjs creates .env with random keys.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { envFile } from './env.mjs'; // also creates .env when it is missing

const VERSION = '1.14.1';
// From checksums.txt of the official release. A changed or broken download is refused.
const FILES = {
  'win32-x64': ['windows_amd64.zip', 'e97e314cde8907ed0a99aebca43f569f9e1ddb0a04e995c37bd04c4acf202734'],
  'win32-arm64': ['windows_arm64.zip', '856c0f35332630ea1ab067824a9e35b64c61b065c573bfc51ecdf87fc6960dca'],
  'linux-x64': ['linux_amd64.tar.gz', '29343c0fec9fd0ef87e68fd339eb7aae4b8c9c22217db7b5695bb0290f91eb54'],
  'linux-arm64': ['linux_arm64.tar.gz', 'b1c0e69aee187f43b31bf819abd269458a1d592cea10a6b2e7b839739740d21b'],
};

const root = resolve(import.meta.dirname, '..');
const folder = join(root, '.livekit');
const program = join(folder, process.platform === 'win32' ? 'livekit-server.exe' : 'livekit-server');

if (!existsSync(program)) await download();

if (!process.argv.includes('--setup-only')) {
  process.loadEnvFile(envFile);
  const { LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  const server = spawn(program, ['--config', join(root, 'livekit.yaml'), '--node-ip', '127.0.0.1'], {
    stdio: 'inherit',
    env: { ...process.env, LIVEKIT_KEYS: `${LIVEKIT_API_KEY}: ${LIVEKIT_API_SECRET}` },
  });
  server.on('exit', (code) => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());
}

async function download() {
  const file = FILES[`${process.platform}-${process.arch}`];
  if (!file) throw new Error('No ready-made LiveKit server for this system. See https://docs.livekit.io/home/self-hosting/local');
  const [name, checksum] = file;
  console.log(`Downloading LiveKit server ${VERSION}...`);
  const answer = await fetch(`https://github.com/livekit/livekit/releases/download/v${VERSION}/livekit_${VERSION}_${name}`);
  if (!answer.ok) throw new Error(`Download failed: ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== checksum) throw new Error('Download is damaged: checksum does not match.');
  mkdirSync(folder, { recursive: true });
  const archive = join(folder, name);
  writeFileSync(archive, bytes);
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  if (spawnSync(tar, ['-xf', archive, '-C', folder], { stdio: 'inherit' }).status !== 0) throw new Error('Could not unpack LiveKit.');
}
