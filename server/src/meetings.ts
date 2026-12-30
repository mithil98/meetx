// Making a meeting, joining it, and what hosts can do.
import { randomUUID } from 'node:crypto';
import { type Request, Router } from 'express';
import { z } from 'zod';
import type { Joined, JoinAnswer, MeetingSummary, RequestAnswer } from '../../shared/types.ts';
import { checkPlan, cleanName, cleanTitle, PlanBody } from './checks.ts';
import { notValid, Refused } from './errors.ts';
import { visitorOf } from './limits.ts';
import { accountOf, signedIn } from './logins.ts';
import { hash, newCode, type Pass, readPass, same, writePass } from './secrets.ts';
import type { Server } from './server.ts';
import { type Account, type Meeting, newMeeting, startNewCall } from './store.ts';
import { MAX_PEOPLE } from './video.ts';

const PASS_LASTS = 24 * 60 * 60 * 1000;

const CreateBody = z.object({ title: z.string().default(''), plan: PlanBody.nullish() });
const JoinBody = z.object({
  /** Only for guests. People with an account always use the name of their account. */
  name: z.string(),
  hostKey: z.string().max(200).nullish(),
  session: z.string().max(1000).nullish(),
});
const StatusBody = z.object({
  hand: z.boolean().optional(),
  captions: z.boolean().optional(),
  signs: z.boolean().optional(),
  recording: z.boolean().optional(),
});
const AnswerBody = z.object({ ids: z.array(z.string()).max(50), admit: z.boolean() });
const ChangeBody = z.object({
  title: z.string().optional(),
  settings: z
    .object({
      access: z.enum(['open', 'ask', 'locked']),
      allowMic: z.boolean(),
      allowCamera: z.boolean(),
      allowScreen: z.boolean(),
      allowChat: z.boolean(),
      allowReactions: z.boolean(),
      allowSigns: z.boolean(),
      showSigns: z.boolean(),
    })
    .partial()
    .default({}),
});
const MuteBody = z.object({ identity: z.string().optional(), source: z.enum(['mic', 'camera', 'screen']) });
const HandsBody = z.object({ identity: z.string().optional() });
const HostBody = z.object({ host: z.boolean() });
const SignsBody = z.object({ allowed: z.boolean() });

const notHost = () => new Refused(403, 'Only a host can do this.');

export function meetingRoutes(server: Server): Router {
  const { config, store, video, waiting, limits } = server;
  const router = Router();

  /** Which account is behind an identity, so that a host can also stop the account of a person they remove. */
  const accounts = new Map<string, string>();
  function remember(identity: string, account: Account): void {
    accounts.set(identity, account.id);
    if (accounts.size > 10_000) accounts.delete(accounts.keys().next().value!); // The oldest one.
  }

  // Passes

  const newPass = ({ code, call }: Meeting): Pass => ({
    code,
    call,
    identity: randomUUID(),
    endsAt: Date.now() + PASS_LASTS,
  });

  /** Is the owner of this meeting signed in on this browser? */
  const isOwner = (request: Request, meeting: Meeting) =>
    meeting.owner !== null && meeting.owner === accountOf(server, request)?.id;

  /** The pass, if it is for the call of this meeting that is going on now. */
  function passFor(request: Request, meeting: Meeting, written: string): Pass | undefined {
    const pass = readPass(written, config.apiSecret);
    if (pass?.code !== meeting.code || pass.call !== meeting.call || pass.endsAt < Date.now()) return undefined;
    // Signing out or changing the password ends the login, and with it this pass.
    return pass.owner && !isOwner(request, meeting) ? undefined : pass;
  }

  /** The person who sent this request, if they really are in this meeting. */
  function senderOf(request: Request, meeting: Meeting): string | undefined {
    const written = request.headers.authorization?.replace(/^Bearer /, '') ?? '';
    return passFor(request, meeting, written)?.identity;
  }

  /** For host actions: returns the meeting and the host's identity, or refuses. */
  function hostOnly(request: Request<{ code: string }>): { meeting: Meeting; me: string } {
    const meeting = store.find(request.params.code);
    const me = senderOf(request, meeting);
    if (!me || !meeting.hosts.includes(me)) throw notHost();
    return { meeting, me };
  }

  /** Changes a meeting for a host. Checks again, because another host may have changed something a moment ago. */
  function changeAsHost(code: string, me: string, edit: (meeting: Meeting) => void): void {
    store.change(code, (meeting) => {
      if (!meeting.hosts.includes(me)) throw notHost();
      edit(meeting);
    });
  }

  // The functions below read the meeting again after each wait, because a host may change it in the meantime.

  /** Opens the video room and lets one person in. */
  async function letIn(pass: Pass, name: string, account: Account | undefined): Promise<Joined> {
    const latest = () => {
      const meeting = store.find(pass.code);
      if (meeting.call !== pass.call || meeting.removed.includes(pass.identity)) {
        throw new Refused(409, 'You are no longer in this call. Try again.');
      }
      return meeting;
    };
    await video.createRoom(latest());
    if (account) {
      store.visit(account.id, pass.code, Date.now());
      remember(pass.identity, account);
    }
    await video.showInfo(latest());
    return {
      status: 'joined',
      token: await video.makeToken(latest(), pass.identity, name),
      url: config.livekitUrl,
      session: writePass(pass, config.apiSecret),
      identity: pass.identity,
    };
  }

  /** Tells everybody in the call about new settings or hosts, and applies the new permissions. */
  async function apply(code: string): Promise<void> {
    const present = await video.people(store.find(code));
    if (present.length === 0) return;
    await video.showInfo(store.find(code));
    await video.applyPermissions(store.find(code), present);
  }

  async function mustBeHere(meeting: Meeting, identity: string): Promise<void> {
    const here = (await video.people(meeting)).some((person) => person.identity === identity);
    if (!here) throw new Refused(404, 'This person already left.');
  }

  async function stillWaiting(code: string, requestId: string): Promise<JoinAnswer> {
    const people = await video.people(store.find(code));
    const { hosts } = store.find(code);
    return { status: 'waiting', requestId, hostHere: people.some((person) => hosts.includes(person.identity)) };
  }

  // Making and joining

  router.post('/meetings', limits.newMeetings, (request, response) => {
    const owner = signedIn(server, request).id;
    const { title, plan } = CreateBody.parse(request.body);
    checkPlan(plan ?? null);
    const meeting = newMeeting({ code: newCode(), title: cleanTitle(title), owner, plan: plan ?? null });
    store.save(meeting);
    store.visit(owner, meeting.code, Date.now());
    response.status(201).json({ code: meeting.code });
  });

  router.get('/meetings/:code', async (request, response) => {
    const meeting = store.find(request.params.code);
    const { code, title, settings } = meeting;
    const host = isOwner(request, meeting);
    const people = (await video.people(meeting)).length;
    response.json({ code, title, access: settings.access, people, host } satisfies MeetingSummary);
  });

  router.post('/meetings/:code/join', async (request, response) => {
    const { code } = request.params;
    const body = JoinBody.parse(request.body);
    const account = accountOf(server, request);
    const name = cleanName(account?.name ?? body.name);

    /** The pass of a person who may walk in, or undefined for a person who must ask. */
    const pass = store.change(code, (meeting): Pass | undefined => {
      const old = body.session ? passFor(request, meeting, body.session) : undefined;
      const wasRemoved =
        (old !== undefined && meeting.removed.includes(old.identity)) ||
        (account !== undefined && meeting.removedAccounts.includes(account.id));
      const owner = isOwner(request, meeting);
      const hasKey = Boolean(body.hostKey && same(hash(body.hostKey), meeting.hostKeyHash));

      if (owner || hasKey) {
        const mine = newPass(meeting);
        // The same person in the same tab, for example after a page refresh.
        if (old && !meeting.removed.includes(old.identity)) mine.identity = old.identity;
        mine.owner = owner;
        // Each new tab adds one host. A call has no more people than this, so older ones are no longer needed.
        const others = meeting.hosts.filter((host) => host !== mine.identity);
        meeting.hosts = [...others, mine.identity].slice(-MAX_PEOPLE);
        return mine;
      }
      // Someone who was already let in may come back.
      if (old && !wasRemoved) return old;
      if (meeting.settings.access === 'locked') throw new Refused(403, 'The host has locked this meeting.');
      return meeting.settings.access === 'open' && !wasRemoved ? newPass(meeting) : undefined;
    });
    if (pass) return void response.json(await letIn(pass, name, account));

    const person = { name, signedIn: account !== undefined, visitor: visitorOf(request) };
    const requestId = waiting.ask(code, person, limits.waitingPlaces);
    if (!requestId) throw new Refused(429, 'Too many people are waiting. Try again in a minute.');
    response.json(await stillWaiting(code, requestId));
  });

  router.get('/meetings/:code/requests/:id', async (request, response) => {
    const { code, id } = request.params;
    const meeting = store.find(code);
    const asked = waiting.check(code, id);
    const account = accountOf(server, request);
    let answer: RequestAnswer;
    if (!asked) answer = { status: 'expired' };
    else if (asked.answer === 'admitted') {
      // The host wants this person back, so an earlier removal of the account no longer counts.
      if (account && meeting.removedAccounts.includes(account.id)) {
        store.change(code, (latest) => {
          latest.removedAccounts = latest.removedAccounts.filter((other) => other !== account.id);
        });
      }
      answer = await letIn(newPass(meeting), asked.name, account);
    } else if (asked.answer === 'denied') answer = { status: 'denied' };
    else answer = await stillWaiting(code, id);
    // Only now, so the person can try again if the video server did not answer.
    if (answer.status !== 'waiting') waiting.forget(code, id);
    response.json(answer);
  });

  /** The person stopped waiting. Only their own browser knows the id. */
  router.delete('/meetings/:code/requests/:id', (request, response) => {
    waiting.forget(request.params.code, request.params.id);
    response.sendStatus(204);
  });

  /**
   * My raised hand, and other facts about me that everybody in the call can see. They go through this server,
   * because LiveKit has only one right for these facts and for the name. With it, a guest could take the host's name.
   */
  router.patch('/meetings/:code/me', async (request, response) => {
    const meeting = store.find(request.params.code);
    const me = senderOf(request, meeting);
    if (!me) throw new Refused(403, 'You are not in this call any more. Join again.');
    const { hand, ...rest } = StatusBody.parse(request.body);
    const attributes: Record<string, string> = {};
    // The time of the hand, so that hosts see who was first.
    if (hand !== undefined) attributes.hand = hand ? String(Date.now()) : '';
    for (const [fact, on] of Object.entries(rest)) attributes[fact] = on ? '1' : '';
    await video.setAttributes(meeting, [me], attributes);
    response.sendStatus(204);
  });

  // Host actions

  router.get('/meetings/:code/waiting', (request, response) => {
    response.json(waiting.list(hostOnly(request).meeting.code));
  });

  router.post('/meetings/:code/waiting', (request, response) => {
    const { code } = hostOnly(request).meeting;
    const { ids, admit } = AnswerBody.parse(request.body);
    waiting.answer(code, ids, admit);
    response.json(waiting.list(code));
  });

  router.patch('/meetings/:code', async (request, response) => {
    const { meeting, me } = hostOnly(request);
    const { title, settings } = ChangeBody.parse(request.body);
    changeAsHost(meeting.code, me, (latest) => {
      if (title !== undefined) latest.title = cleanTitle(title);
      latest.settings = { ...latest.settings, ...settings };
    });
    if (settings.access === 'open') {
      const everybody = waiting.list(meeting.code).map((person) => person.id);
      waiting.answer(meeting.code, everybody, true);
    }
    await apply(meeting.code);
    response.sendStatus(204);
  });

  /** Mutes one person, or everybody except the host who asked. */
  router.post('/meetings/:code/mute', async (request, response) => {
    const { meeting, me } = hostOnly(request);
    const { identity, source } = MuteBody.parse(request.body);
    const present = await video.people(meeting);
    const targets = present.filter((person) => (identity ? person.identity === identity : person.identity !== me));
    await video.mute(meeting, targets, source);
    response.sendStatus(204);
  });

  /** Lowers the hand of one person, or all hands. */
  router.post('/meetings/:code/lower-hands', async (request, response) => {
    const { meeting } = hostOnly(request);
    const { identity } = HandsBody.parse(request.body);
    const raised = (await video.people(meeting)).filter((person) => person.attributes.hand);
    const targets = raised.map((person) => person.identity).filter((other) => !identity || other === identity);
    await video.setAttributes(meeting, targets, { hand: '' });
    response.sendStatus(204);
  });

  router.put('/meetings/:code/people/:identity/host', async (request, response) => {
    const { meeting, me } = hostOnly(request);
    const { identity } = request.params;
    const { host } = HostBody.parse(request.body);
    await mustBeHere(meeting, identity);
    changeAsHost(meeting.code, me, (latest) => {
      latest.hosts = latest.hosts.filter((other) => other !== identity);
      if (host) latest.hosts.push(identity);
      if (latest.hosts.length === 0) throw new Refused(409, 'A meeting needs at least one host.');
    });
    await apply(meeting.code);
    response.sendStatus(204);
  });

  /** Turns the sign language captions of one person off or on. Everybody's app ignores captions of people who are off. */
  router.put('/meetings/:code/people/:identity/signs', async (request, response) => {
    const { meeting, me } = hostOnly(request);
    const { identity } = request.params;
    const { allowed } = SignsBody.parse(request.body);
    await mustBeHere(meeting, identity);
    changeAsHost(meeting.code, me, (latest) => {
      latest.signsOff = latest.signsOff.filter((other) => other !== identity);
      if (!allowed) latest.signsOff.push(identity);
    });
    await apply(meeting.code);
    response.sendStatus(204);
  });

  router.delete('/meetings/:code/people/:identity', async (request, response) => {
    const { meeting, me } = hostOnly(request);
    const { identity } = request.params;
    if (identity === me) throw new Refused(400, 'Use Leave to leave the meeting yourself.');
    if (identity.length > 100) throw notValid();
    changeAsHost(meeting.code, me, (latest) => {
      latest.hosts = latest.hosts.filter((other) => other !== identity);
      latest.removed.push(identity);
      const account = accounts.get(identity);
      if (account) latest.removedAccounts.push(account);
      // In an open meeting, a removed person could walk back in as somebody new.
      if (latest.settings.access === 'open') latest.settings.access = 'ask';
    });
    try {
      await video.remove(meeting, identity);
    } finally {
      await apply(meeting.code);
    }
    response.sendStatus(204);
  });

  router.post('/meetings/:code/end', async (request, response) => {
    const { meeting, me } = hostOnly(request);
    // First the passes and then the room. Otherwise somebody could come back between the two.
    changeAsHost(meeting.code, me, startNewCall);
    try {
      await video.endRoom(meeting);
    } catch (error) {
      // The call goes on, so its passes must work again. Then the host can try once more.
      const { call, hosts, removed, removedAccounts, signsOff } = meeting;
      store.change(meeting.code, (latest) => Object.assign(latest, { call, hosts, removed, removedAccounts, signsOff }));
      throw error;
    }
    response.sendStatus(204);
  });

  return router;
}
