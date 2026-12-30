import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { makeServer } from './server.ts';

const config = readConfig();
createApp(makeServer(config)).listen(config.port, config.host, (error) => {
  if (error) throw error; // For example when another program uses the port.
  console.log(`MeetX API on http://localhost:${config.port}`);
});

// "docker stop" sends SIGTERM. In a container Node.js is process 1, and Linux ignores the signal there unless we handle it.
process.on('SIGTERM', () => process.exit());
