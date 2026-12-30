import type { Config } from './config.ts';
import { Tries, visitorLimits } from './limits.ts';
import { Store } from './store.ts';
import { Video } from './video.ts';
import { WaitingRoom } from './waiting.ts';

/** Everything that the web addresses need. */
export const makeServer = (config: Config) => ({
  config,
  store: new Store(config.dataFolder),
  video: new Video(config),
  waiting: new WaitingRoom(),
  tries: new Tries(),
  limits: visitorLimits(config),
});
export type Server = ReturnType<typeof makeServer>;
