import type { AnimatedIconFrames, AnimatedIconName } from './types';

export type AnimatedIconLoader = () => Promise<AnimatedIconFrames>;
export type AnimatedIconLoaders = Readonly<Record<AnimatedIconName, AnimatedIconLoader>>;

/** Literal dynamic imports keep module resolution explicit and compile-time checked for every icon. */
export const ANIMATED_ICON_LOADERS: AnimatedIconLoaders = {
  ruby: async () => (await import('./frames/ruby')).RUBY_FRAMES,
  emerald: async () => (await import('./frames/emerald')).EMERALD_FRAMES,
  diamond: async () => (await import('./frames/diamond')).DIAMOND_FRAMES,
  coin: async () => (await import('./frames/coin')).COIN_FRAMES,
  dehumidifier: async () => (await import('./frames/dehumidifier')).DEHUMIDIFIER_FRAMES,
  megamind: async () => (await import('./frames/megamind')).MEGAMIND_FRAMES,
  pearl: async () => (await import('./frames/pearl')).PEARL_FRAMES,
  'pmux-bot-type': async () => (await import('./frames/pmux-bot-type')).PMUX_BOT_TYPE_FRAMES,
};

export type AnimatedIconRegistry = {
  /** Synchronous lookup of successfully loaded frames only. */
  get(name: AnimatedIconName): AnimatedIconFrames | undefined;
  /** Loads the frames for one icon. Concurrent calls share one request; successes are cached, rejections never are. */
  load(name: AnimatedIconName): Promise<AnimatedIconFrames>;
};

export function createAnimatedIconRegistry(loaders: AnimatedIconLoaders = ANIMATED_ICON_LOADERS): AnimatedIconRegistry {
  const loaded = new Map<AnimatedIconName, AnimatedIconFrames>();
  const inFlight = new Map<AnimatedIconName, Promise<AnimatedIconFrames>>();
  return {
    get: name => loaded.get(name),
    load(name) {
      const cached = loaded.get(name);
      if (cached) return Promise.resolve(cached);
      const pending = inFlight.get(name);
      if (pending) return pending;

      const request = Promise.resolve()
        .then(loaders[name])
        .then(frames => {
          loaded.set(name, frames);
          return frames;
        })
        .finally(() => inFlight.delete(name));
      inFlight.set(name, request);
      return request;
    },
  };
}

/** Process-wide registry used by the footer unless a test injects another one. */
export const animatedIcons: AnimatedIconRegistry = createAnimatedIconRegistry();
