// Creates .env with random keys when it does not exist yet. An existing .env is never changed.
// It uses only Node itself, so Docker users do not need "npm install" first.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
export const envFile = join(root, '.env');

if (!existsSync(envFile)) {
  const example = readFileSync(join(root, '.env.example'), 'utf8');
  writeFileSync(
    envFile,
    example
      .replace('LIVEKIT_API_KEY=', `LIVEKIT_API_KEY=meetx${randomBytes(6).toString('hex')}`)
      .replace('LIVEKIT_API_SECRET=', `LIVEKIT_API_SECRET=${randomBytes(32).toString('hex')}`),
    // Two commands at the same moment: the second one fails here instead of replacing the keys of the first.
    { flag: 'wx' },
  );
  console.log('Created .env with new random keys.');
}
