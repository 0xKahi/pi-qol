import { COIN_FRAMES } from './frames/coin';
import { DEHUMIDIFIER_FRAMES } from './frames/dehumidifier';
import { DIAMOND_FRAMES } from './frames/diamond';
import { EMERALD_FRAMES } from './frames/emerald';
import { MEGAMIND_FRAMES } from './frames/megamind';
import { RUBY_FRAMES } from './frames/ruby';
import type { AnimatedIconFrames, AnimatedIconName } from './types';

export const ANIMATED_ICONS: Readonly<Record<AnimatedIconName, AnimatedIconFrames>> = {
  ruby: RUBY_FRAMES,
  emerald: EMERALD_FRAMES,
  diamond: DIAMOND_FRAMES,
  coin: COIN_FRAMES,
  dehumidifier: DEHUMIDIFIER_FRAMES,
  megamind: MEGAMIND_FRAMES,
};
