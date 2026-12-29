function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run "npm run dev" once, or copy .env.example to .env.`);
  return value;
}

export const config = {
  /** Only this computer by default. In Docker it is 0.0.0.0, because requests come from outside the container. */
  host: process.env.HOST ?? '127.0.0.1',
  port: Number(process.env.PORT ?? 3001),
  apiKey: required('LIVEKIT_API_KEY'),
  apiSecret: required('LIVEKIT_API_SECRET'),
  /** Address given to browsers. */
  livekitUrl: required('LIVEKIT_URL'),
  /** Address this server uses itself. In Docker the video server has another name than in the browser. */
  livekitInternalUrl: process.env.LIVEKIT_INTERNAL_URL ?? required('LIVEKIT_URL'),
  dataFolder: process.env.DATA_FOLDER ?? '../data',
};
