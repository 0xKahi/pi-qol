export const ANIMATED_ICON_NAMES = ['ruby', 'emerald', 'diamond', 'glass', 'megamind', 'pearl', 'earth', 'sun', 'ippon-seo-nagi'] as const;
export type AnimatedIconName = (typeof ANIMATED_ICON_NAMES)[number];
export type AnimatedIconSetting = AnimatedIconName | 'random';

export type AnimatedIconFrames = {
  /** Base64-encoded PNG frames. */
  frames: readonly string[];
  /** Per-frame display duration in milliseconds, aligned with `frames`. */
  delaysMs: readonly number[];
};
