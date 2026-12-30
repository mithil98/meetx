// Accounts: making one, signing in and out, and the list of meetings on the home page.
import { randomUUID } from 'node:crypto';
import { type Request, Router } from 'express';
import { z } from 'zod';
import type { ListedMeeting } from '../../shared/types.ts';
import { checkPlan, cleanEmail, cleanName, cleanTitle, PlanBody } from './checks.ts';
import { Refused } from './errors.ts';
import { permit, questionForGoogle } from './google.ts';
import { visitorOf } from './limits.ts';
import { accountOf, changedMeanwhile, endLogin, loginOf, signedIn, startLogin } from './logins.ts';
import { checkNewPassword, hashPassword, isPassword } from './passwords.ts';
import { hash, same } from './secrets.ts';
import type { Server } from './server.ts';
import { type Account, toMe } from './store.ts';

const SignUpBody = z.object({ name: z.string(), email: z.string(), password: z.string() });
const SignInBody = z.object({ email: z.string(), password: z.string() });
const RenameBody = z.object({ name: z.string() });
const PasswordBody = z.object({ current: z.string().nullish(), new: z.string() });
/** The password again, for actions that need it. */
const AgainBody = z.object({ password: z.string().nullish() });
const BringBody = z.object({
  meetings: z.array(z.object({ code: z.string(), hostKey: z.string().nullish(), at: z.int().min(0) })).max(100),
});
const MeetingBody = z.object({ title: z.string(), plan: PlanBody.nullish() });

const emailTaken = () => new Refused(409, 'This email address already has an account. Sign in instead.');
const SIGNED_IN_JUST_NOW = 10;

export function accountRoutes(server: Server): Router {
  const { store, video, tries, limits, config } = server;
  const router = Router();

  // Signing up, in and out

  router.post('/signup', limits.signUps, async (request, response) => {
    const body = SignUpBody.parse(request.body);
    const [name, email] = [cleanName(body.name), cleanEmail(body.email)];
    checkNewPassword(body.password, email);
    // This tells who has an account here. Hiding it needs emails, and the limit makes it slow to try many addresses.
    if (store.accountByEmail(email)) throw emailTaken();
    const passwordHash = await hashPassword(body.password);
    const account: Account = { id: randomUUID(), email, name, passwordHash, googleId: null, picture: null };
    if (!store.addAccount(account)) throw emailTaken();
    startLogin(server, request, response, account);
    response.status(201).json(toMe(account));
  });

  router.post('/login', limits.signIns, async (request, response) => {
    const { email: typed, password } = SignInBody.parse(request.body);
    const email = cleanEmail(typed);
    // Together with the visitor. Otherwise a stranger could use up the tries of the real owner.
    const who = `${email} ${visitorOf(request)}`;
    tries.start(who);
    const account = store.accountByEmail(email);
    if (!(await isPassword(account?.passwordHash, password)) || !account) {
      // The same words for a wrong password and an unknown address, so this does not tell who has an account here.
      throw new Refused(403, 'This email and password do not match. If you joined with Google, use the Google button.');
    }
    tries.wasRight(who);
    startLogin(server, request, response, account);
    response.json(toMe(account));
  });

  router.post('/logout', (request, response) => {
    endLogin(server, request, response);
    response.sendStatus(204);
  });

  // My account

  /** For actions that must not work for somebody who only found an open browser. */
  async function checkAgain(request: Request, account: Account, password: string | null | undefined): Promise<void> {
    if (account.passwordHash === null) {
      // People who only use Google have no password to ask for, but they can sign in again.
      if (store.isNewLogin(loginOf(request), SIGNED_IN_JUST_NOW)) return;
      const text = 'For your safety, sign out and sign in with Google again. Then you have 10 minutes to do this.';
      throw new Refused(403, text);
    }
    // Not the email address: strangers can use up the tries of that one.
    tries.start(account.id);
    if (!(await isPassword(account.passwordHash, password ?? ''))) {
      throw new Refused(403, 'This is not your current password.');
    }
    tries.wasRight(account.id);
  }

  /** Checking a password takes a moment. Refuses when the password or the login changed in that time. */
  function mustBeUnchanged(request: Request, account: Account): void {
    const now = accountOf(server, request);
    if (now?.id !== account.id || now.passwordHash !== account.passwordHash) throw changedMeanwhile();
  }

  router.get('/me', (request, response) => {
    const account = accountOf(server, request);
    // "google" says if "Continue with Google" is set up on this server.
    response.json({ me: account ? toMe(account) : null, google: config.google !== undefined });
  });

  router.patch('/me', (request, response) => {
    const { id } = signedIn(server, request);
    const name = cleanName(RenameBody.parse(request.body).name);
    response.json(toMe(store.changeAccount(id, '', (account) => void (account.name = name))));
  });

  /** Also signs out every other browser, in case somebody else knew the old password. */
  router.put('/me/password', async (request, response) => {
    const account = signedIn(server, request);
    const body = PasswordBody.parse(request.body);
    checkNewPassword(body.new, account.email);
    await checkAgain(request, account, body.current);
    const passwordHash = await hashPassword(body.new);
    mustBeUnchanged(request, account);
    const changed = store.changeAccount(account.id, loginOf(request), (now) => void (now.passwordHash = passwordHash));
    response.json(toMe(changed));
  });

  /** Google becomes a second way into the account, so this needs the password. The browser then goes to the address. */
  router.post('/me/google', async (request, response) => {
    const account = signedIn(server, request);
    if (account.googleId !== null) throw new Refused(409, 'Google is already connected.');
    await checkAgain(request, account, AgainBody.parse(request.body).password);
    const address = questionForGoogle(server, request, response, (secret) => permit(server, account, secret));
    if (!address) throw new Refused(409, 'Google sign-in is not set up on this server yet.');
    response.json({ address });
  });

  router.delete('/me/google', async (request, response) => {
    const account = signedIn(server, request);
    await checkAgain(request, account, AgainBody.parse(request.body).password);
    mustBeUnchanged(request, account);
    const changed = store.changeAccount(account.id, loginOf(request), (now) => {
      if (now.passwordHash === null) throw new Refused(409, 'Set a password first, so that you can still sign in.');
      now.googleId = null;
      now.picture = null;
    });
    response.json(toMe(changed));
  });

  router.delete('/me', async (request, response) => {
    const account = signedIn(server, request);
    await checkAgain(request, account, AgainBody.parse(request.body).password);
    // Nothing else can happen between these three lines, because none of them waits.
    mustBeUnchanged(request, account);
    const owned = store.owned(account.id);
    store.deleteAccount(account.id);
    // Without its meeting, nobody could be host in a call that is still running. So it ends.
    await video.endAll(owned);
    response.sendStatus(204);
  });

  // My meetings

  router.get('/me/meetings', async (request, response) => {
    const me = signedIn(server, request).id;
    const list = store.list(me);
    // The list is still useful when the video server does not answer.
    const people = await video.countPeople(list.map(({ meeting }) => meeting)).catch(() => new Map<string, number>());
    const answer: ListedMeeting[] = list.map(({ meeting: { code, title, plan, owner }, usedAt }) => ({
      code,
      title,
      plan,
      usedAt,
      host: owner === me,
      people: people.get(code) ?? 0,
    }));
    response.json(answer);
  });

  /**
   * Adds meetings that this browser remembers from before the person signed in.
   * A meeting from before accounts existed gets its owner here: the person with its host key.
   */
  router.post('/me/meetings', (request, response) => {
    const me = signedIn(server, request).id;
    for (const { code, hostKey, at } of BringBody.parse(request.body).meetings) {
      try {
        store.change(code, (meeting) => {
          if (hostKey && same(hash(hostKey), meeting.hostKeyHash)) meeting.owner ??= me;
        });
        store.visit(me, code, Math.min(at, Date.now()));
      } catch (error) {
        // Meetings are deleted after 90 days without use. Then there is nothing to add.
        if (!(error instanceof Refused)) throw error;
      }
    }
    response.sendStatus(204);
  });

  /** Changes the title or the time from the home page. */
  router.put('/me/meetings/:code', async (request, response) => {
    const { code } = request.params;
    const me = signedIn(server, request).id;
    const { title, plan } = MeetingBody.parse(request.body);
    checkPlan(plan ?? null);
    store.change(code, (meeting) => {
      if (meeting.owner !== me) throw new Refused(403, 'Only the person who made this meeting can change it.');
      meeting.title = cleanTitle(title);
      meeting.plan = plan ?? null;
    });
    const running = await video.people(store.find(code));
    if (running.length > 0) await video.showInfo(store.find(code));
    response.sendStatus(204);
  });

  /** The owner deletes the meeting, so its link stops working. Other people only take it off their own list. */
  router.delete('/me/meetings/:code', async (request, response) => {
    const { code } = request.params;
    const me = signedIn(server, request).id;
    const meeting = store.find(code);
    if (meeting.owner === me) {
      await video.endRoom(meeting);
      store.delete(code);
    } else {
      store.forgetVisit(me, code);
    }
    response.sendStatus(204);
  });

  return router;
}
