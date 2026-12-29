import { app } from './app.ts';
import { config } from './config.ts';

app.listen(config.port, config.host, () => console.log(`MeetX API on http://localhost:${config.port}`));

// "docker stop" sends SIGTERM. In a container Node is process 1, and Linux ignores the signal there unless we handle it.
process.on('SIGTERM', () => process.exit());
