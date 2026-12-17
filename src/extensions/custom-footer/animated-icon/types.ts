export const ANIMATED_ICON_NAMES = ['ruby', 'emerald', 'diamond', 'coin', 'dehumidifier', 'megamind', 'pearl', 'pmux-bot-type'] as const;
export type AnimatedIconName = (typeof ANIMATED_ICON_NAMES)[number];
export type AnimatedIconSetting = AnimatedIconName | 'random';

export type AnimatedIconFrames = {
  /** Base64-encoded PNG frames. */
  frames: readonly string[];
  /** Per-frame display duration in milliseconds, aligned with `frames`. */
  delaysMs: readonly number[];
};
