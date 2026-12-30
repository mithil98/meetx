// A film of two real signers for the fake camera: "Hello", then "How are you", then resting hands.
// The people in it are students, so the film is downloaded for the test and is not part of this project.
// Source: INCLUDE, https://zenodo.org/records/4010759 (CC BY 4.0), by Sridhar, Ganesan, Kumar and Khapra.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { inflateRawSync } from 'node:zlib';

const folder = resolve(import.meta.dirname, '.film');
export const film = join(folder, 'hello-how-are-you.mjpeg');

/** Two files inside a large ZIP file. The numbers are the first and last byte of each. */
const ZIP = 'https://zenodo.org/api/records/4010759/files/Greetings_1of2.zip/content';
const CLIPS = [
  { name: 'hello', bytes: '152-13510879', hash: 'ee17e5ad43c8d2b926c609949a67b236c05b4889d91367af4886c1aa9a88cb52' },
  { name: 'how-are-you', bytes: '279831095-297373450', hash: '39cf67978e8064fdea22d1cfa960d19c001f515050aa504b03663efbd3613d63' },
];

/** Returns a reason when the film cannot be made here. */
export async function makeFilm(): Promise<string | undefined> {
  if (existsSync(film)) return;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    return 'Install ffmpeg to test sign language with a film of real signers.';
  }
  mkdirSync(folder, { recursive: true });
  for (const [i, { name, bytes, hash }] of CLIPS.entries()) {
    const file = join(folder, `${name}.mov`);
    const good = (clip: Buffer) => createHash('sha256').update(clip).digest('hex') === hash;
    if (existsSync(file) && good(readFileSync(file))) continue;
    if (i > 0) await wait(10_000); // Zenodo asks programs for this pause.
    let clip: Buffer;
    try {
      const answer = await fetch(ZIP, { headers: { Range: `bytes=${bytes}` } });
      if (answer.status !== 206) return `Zenodo did not give the film of real signers (${answer.status}). Try again later.`;
      clip = inflateRawSync(Buffer.from(await answer.arrayBuffer()));
    } catch (problem) {
      return `The film of real signers did not download: ${(problem as Error).message}`;
    }
    if (!good(clip)) return 'The downloaded film is damaged.';
    writeFileSync(file, clip);
  }
  // A short rest between the signs keeps them in one sentence. The long rest at the end finishes it.
  const still = (start: number, stop: number) => `fps=30,scale=1280:720,tpad=start_mode=clone:stop_mode=clone:start_duration=${start}:stop_duration=${stop}`;
  const [hello, howAreYou] = CLIPS.map(({ name }) => join(folder, `${name}.mov`)) as [string, string];
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-i', hello, '-i', howAreYou],
    ...['-filter_complex', `[0:v]${still(1.5, 0.2)}[a];[1:v]${still(0, 5)}[b];[a][b]concat=n=2:v=1`],
    ...['-an', '-c:v', 'mjpeg', '-q:v', '4', film],
  ]);
}
