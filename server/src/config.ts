function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run "npm run dev" once, or copy .env.example to .env.`);
  return value;
}

/** A whole number that is not below 0. */
function number(name: string, normal: number): number {
  const value = Number(process.env[name] || normal);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} is not a valid number.`);
  return value;
}

/** Made in the Google Cloud console. .env.example explains how. */
export type Google = { clientId: string; clientSecret: string; tokenUrl: string };

/** Undefined when "Continue with Google" is not set up. */
function google(): Google | undefined {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return undefined;
  return { clientId, clientSecret, tokenUrl: 'https://oauth2.googleapis.com/token' };
}

export function readConfig() {
  const livekitUrl = required('LIVEKIT_URL');
  return {
    /** Only this computer by default. In Docker it is 0.0.0.0, because requests come from outside the container. */
    host: process.env.HOST ?? '127.0.0.1',
    port: number('PORT', 3001),
    apiKey: required('LIVEKIT_API_KEY'),
    apiSecret: required('LIVEKIT_API_SECRET'),
    /** Address given to browsers. */
    livekitUrl,
    /** Address this server uses itself. In Docker the video server has another name than in the browser. */
    livekitInternalUrl: process.env.LIVEKIT_INTERNAL_URL ?? livekitUrl,
    dataFolder: process.env.DATA_FOLDER ?? '../data',
    /** How many web servers stand between the internet and MeetX. They tell us the real address of each visitor. */
    proxies: number('TRUST_PROXY', 0),
    google: google(),
  };
}
export type Config = ReturnType<typeof readConfig>;
