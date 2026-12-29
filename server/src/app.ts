import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Joined, JoinAnswer, MeetingSummary, RequestAnswer, Settings } from '../../shared/types.ts';
import { config } from './config.ts';
import { hash, newCode, newKey, readSession, same, signSession } from './secrets.ts';
import { findMeeting, type Meeting, saveMeeting } from './store.ts';
import * as video from './video.ts';
import * as waiting from './waiting.ts';

/** An error whose message is safe to show to the user. */
class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_SETTINGS: Settings = {
  access: 'ask',
  allowMic: true,
  allowCamera: true,
  allowScreen: true,
  allowChat: true,
  allowReactions: true,
};

const Name = z.string().trim().min(1).max(60);
const JoinBody = z.object({ name: Name, hostKey: z.string().max(200).optional(), session: z.string().max(300).optional() });
const ChangeBody = z.object({
  title: z.string().trim().max(80).optional(),
  settings: z
    .object({
      access: z.enum(['open', 'ask', 'locked']),
      allowMic: z.boolean(),
      allowCamera: z.boolean(),
      allowScreen: z.boolean(),
      allowChat: z.boolean(),
      allowReactions: z.boolean(),
    })
    .partial()
    .optional(),
});
const AnswerBody = z.object({ ids: z.array(z.string().max(60)).max(50), admit: z.boolean() });
const MuteBody = z.object({ identity: z.string().max(60).optional(), source: z.enum(['mic', 'camera', 'screen']) });
const HandsBody = z.object({ identity: z.string().max(60).optional() });
const HostBody = z.object({ host: z.boolean() });

function meetingOf(req: Request): Meeting {
  const meeting = findMeeting(String(req.params.code));
  if (!meeting) throw new Refused(404, 'No meeting has this code. Check the link and try again.');
  return meeting;
}

/** For host actions: returns the meeting and the host's identity, or refuses. */
function hostOnly(req: Request): { meeting: Meeting; me: string } {
  const meeting = meetingOf(req);
  const session = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
  const me = readSession(session, meeting.code, config.apiSecret);
  if (!me || !meeting.hosts.includes(me)) throw new Refused(403, 'Only a host can do this.');
  return { meeting, me };
}

async function letIn(meeting: Meeting, identity: string, name: string): Promise<Joined> {
  saveMeeting(meeting);
  await video.openRoom(meeting.code);
  return {
    status: 'joined',
    token: await video.makeToken(meeting.code, identity, name),
    url: config.livekitUrl,
    session: signSession(meeting.code, identity, config.apiSecret),
    identity,
  };
}

const hostHere = async (meeting: Meeting) =>
  (await video.people(meeting.code)).some((p) => meeting.hosts.includes(p.identity));

// ponytail: no request limits. Add express-rate-limit before putting this on the internet.
export const app = express();
app.use(express.json({ limit: '20kb' }));

app.post('/api/meetings', (_req, res) => {
  const hostKey = newKey();
  const meeting: Meeting = {
    code: newCode(),
    title: '',
    hostKeyHash: hash(hostKey),
    settings: DEFAULT_SETTINGS,
    hosts: [],
    removed: [],
  };
  saveMeeting(meeting);
  res.status(201).json({ code: meeting.code, hostKey });
});

app.get('/api/meetings/:code', async (req, res) => {
  const { code, title, settings } = meetingOf(req);
  const summary: MeetingSummary = { code, title, access: settings.access, people: (await video.people(code)).length };
  res.json(summary);
});

app.post('/api/meetings/:code/join', async (req, res: Response<JoinAnswer>) => {
  const meeting = meetingOf(req);
  const { name, hostKey, session } = JoinBody.parse(req.body);
  const known = session ? readSession(session, meeting.code, config.apiSecret) : undefined;
  const wasRemoved = known !== undefined && meeting.removed.includes(known);
  const identity = known && !wasRemoved ? known : randomUUID();

  if (hostKey && same(hash(hostKey), meeting.hostKeyHash)) {
    if (!meeting.hosts.includes(identity)) meeting.hosts.push(identity);
    return void res.json(await letIn(meeting, identity, name));
  }
  // Someone who was already let in may come back, for example after a page refresh.
  if (identity === known) return void res.json(await letIn(meeting, identity, name));

  const { access } = meeting.settings;
  if (access === 'locked') throw new Refused(403, 'The host has locked this meeting.');
  if (access === 'open' && !wasRemoved) return void res.json(await letIn(meeting, identity, name));

  const requestId = waiting.ask(meeting.code, name);
  if (!requestId) throw new Refused(429, 'Too many people are waiting. Try again in a minute.');
  res.json({ status: 'waiting', requestId, hostHere: await hostHere(meeting) });
});

app.get('/api/meetings/:code/requests/:id', async (req, res: Response<RequestAnswer>) => {
  const meeting = meetingOf(req);
  const request = waiting.check(meeting.code, req.params.id);
  if (!request) return void res.json({ status: 'expired' });
  if (request.answer === 'denied') {
    waiting.forget(meeting.code, req.params.id);
    return void res.json({ status: 'denied' });
  }
  if (request.answer === 'admitted') {
    const joined = await letIn(meeting, randomUUID(), request.name);
    // Only now, so the person can try again if the video server did not answer.
    waiting.forget(meeting.code, req.params.id);
    return void res.json(joined);
  }
  res.json({ status: 'waiting', requestId: req.params.id, hostHere: await hostHere(meeting) });
});

/** The person stopped waiting. Only their own browser knows the id. */
app.delete('/api/meetings/:code/requests/:id', (req, res) => {
  waiting.forget(req.params.code, req.params.id);
  res.sendStatus(204);
});

// Host actions

app.get('/api/meetings/:code/waiting', (req, res) => {
  res.json(waiting.waitingList(hostOnly(req).meeting.code));
});

app.post('/api/meetings/:code/waiting', (req, res) => {
  const { meeting } = hostOnly(req);
  const { ids, admit } = AnswerBody.parse(req.body);
  waiting.answer(meeting.code, ids, admit);
  res.json(waiting.waitingList(meeting.code));
});

app.patch('/api/meetings/:code', async (req, res) => {
  const { meeting } = hostOnly(req);
  const { title, settings } = ChangeBody.parse(req.body);
  if (title !== undefined) meeting.title = title;
  meeting.settings = { ...meeting.settings, ...settings };
  saveMeeting(meeting);
  if (settings?.access === 'open') {
    waiting.answer(meeting.code, waiting.waitingList(meeting.code).map((p) => p.id), true);
  }
  await video.applyMeeting(meeting.code);
  res.sendStatus(204);
});

/** Mutes one person, or everybody except the host who asked. */
app.post('/api/meetings/:code/mute', async (req, res) => {
  const { meeting, me } = hostOnly(req);
  const { identity, source } = MuteBody.parse(req.body);
  const present = await video.people(meeting.code);
  const targets = present.filter((p) => (identity ? p.identity === identity : p.identity !== me));
  await Promise.all(targets.map((p) => video.mute(meeting.code, p, source)));
  res.sendStatus(204);
});

app.post('/api/meetings/:code/lower-hands', async (req, res) => {
  const { meeting } = hostOnly(req);
  const { identity } = HandsBody.parse(req.body);
  const raised = (await video.people(meeting.code)).filter((p) => p.attributes.hand);
  const targets = raised.filter((p) => !identity || p.identity === identity);
  await Promise.all(targets.map((p) => video.lowerHand(meeting.code, p.identity)));
  res.sendStatus(204);
});

app.put('/api/meetings/:code/people/:identity/host', async (req, res) => {
  const { code } = hostOnly(req).meeting;
  const { host } = HostBody.parse(req.body);
  const { identity } = req.params;
  const present = await video.people(code);
  if (!present.some((p) => p.identity === identity)) throw new Refused(404, 'This person already left.');
  // Read the meeting only now. Another host may have changed it while we waited.
  const { meeting } = hostOnly(req);
  meeting.hosts = meeting.hosts.filter((h) => h !== identity);
  if (host) meeting.hosts.push(identity);
  if (meeting.hosts.length === 0) throw new Refused(409, 'A meeting needs at least one host.');
  saveMeeting(meeting);
  await video.applyMeeting(meeting.code);
  res.sendStatus(204);
});

app.delete('/api/meetings/:code/people/:identity', async (req, res) => {
  const { meeting, me } = hostOnly(req);
  const { identity } = req.params;
  if (identity === me) throw new Refused(400, 'Use Leave to leave the meeting yourself.');
  meeting.hosts = meeting.hosts.filter((h) => h !== identity);
  meeting.removed.push(identity);
  saveMeeting(meeting);
  await video.remove(meeting.code, identity);
  res.sendStatus(204);
});

app.post('/api/meetings/:code/end', async (req, res) => {
  const { meeting } = hostOnly(req);
  await video.endRoom(meeting.code);
  res.sendStatus(204);
});

app.use('/api', () => {
  throw new Refused(404, 'Unknown address.');
});

// After "npm run build" this server also serves the web app.
const web = resolve(import.meta.dirname, '../../client/dist');
if (existsSync(web)) {
  app.use(express.static(web));
  app.get('/{*page}', (_req, res) => res.sendFile(resolve(web, 'index.html')));
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof Refused) return void res.status(error.status).json({ error: error.message });
  if (error instanceof z.ZodError) return void res.status(400).json({ error: 'Something in this request is not valid.' });
  const status = (error as { status?: number }).status;
  if (status && status < 500) return void res.status(400).json({ error: 'Something in this request is not valid.' });
  console.error(error);
  res.status(502).json({ error: 'The video server did not answer. Try again in a moment.' });
});
