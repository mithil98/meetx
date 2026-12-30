// Puts the parts of the server together.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ServerError } from 'livekit-server-sdk';
import { z } from 'zod';
import { accountRoutes } from './accounts.ts';
import type { Config } from './config.ts';
import { notValid, Refused } from './errors.ts';
import { googleRoutes } from './google.ts';
import { isHttps } from './logins.ts';
import { meetingRoutes } from './meetings.ts';
import type { Server } from './server.ts';

/** The web app, after "npm run build". */
const WEB = resolve(import.meta.dirname, '../../client/dist');

/**
 * Tells browsers what our pages may load and where they may connect. If somebody finds a way to put foreign code
 * into a page, the browser does not run it.
 */
function contentPolicy({ livekitUrl }: Config): string {
  const video = new URL(livekitUrl);
  // The video library uses both kinds of address for the same server.
  const videoServer = `${video.protocol}//${video.host} ${video.protocol.replace('ws', 'http')}//${video.host}`;
  return [
    "default-src 'self'",
    // Background blur and sign language run WebAssembly programs.
    "script-src 'self' 'wasm-unsafe-eval'",
    // The animation library changes styles of elements directly.
    "style-src 'self' 'unsafe-inline'",
    `connect-src 'self' ${videoServer}`,
    // Google shows the pictures of people who sign in with it.
    "img-src 'self' blob: data: https://*.googleusercontent.com",
    // Vite puts very small fonts into the CSS file itself.
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    // No other website may show MeetX inside itself and trick people into clicking something.
    "frame-ancestors 'none'",
  ].join('; ');
}

export function createApp(server: Server) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', server.config.proxies);

  const policy = contentPolicy(server.config);
  app.use((request, response, next) => {
    response.set({
      'Content-Security-Policy': policy,
      'X-Frame-Options': 'DENY', // "frame-ancestors" for older browsers.
      'X-Content-Type-Options': 'nosniff',
      // The address of a page contains the meeting code, so other websites do not get it.
      'Referrer-Policy': 'same-origin',
    });
    if (isHttps(request)) response.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  app.use('/api', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', ownWebsiteOnly, server.limits.requests, express.json({ limit: '20kb' }));
  app.use('/api', meetingRoutes(server), accountRoutes(server), googleRoutes(server));
  app.use('/api', () => {
    throw new Refused(404, 'Unknown address.');
  });

  // Every other address opens the web app. Browsers ask for a new version each time ("max-age=0"),
  // otherwise they may show an old page after an update.
  if (existsSync(WEB)) {
    app.use(express.static(WEB));
    app.get('/{*page}', (_request, response) => response.sendFile(resolve(WEB, 'index.html')));
  }

  app.use(answerProblem);
  return app;
}

/** Browsers say which website a request comes from. Another website may not change anything here. */
function ownWebsiteOnly(request: Request, _response: Response, next: NextFunction): void {
  const from = String(request.headers['sec-fetch-site']);
  const changes = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  if (changes && ['cross-site', 'same-site'].includes(from)) throw new Refused(403, 'Open MeetX itself to do this.');
  next();
}

/** Express knows by the four parameters that this function handles errors. */
function answerProblem(error: unknown, _request: Request, response: Response, next: NextFunction): void {
  if (response.headersSent) return next(error);
  // Express gives a status below 500 when a request is too long, broken or has a strange address.
  const { status = 500 } = error as { status?: number };
  const badRequest = error instanceof z.ZodError || (status < 500 && !(error instanceof ServerError));
  const refused = error instanceof Refused ? error : badRequest ? notValid() : undefined;
  if (refused) return void response.status(refused.status).json({ error: refused.message });
  console.error(error);
  response.status(502).json({ error: 'The video server did not answer. Try again in a moment.' });
}
