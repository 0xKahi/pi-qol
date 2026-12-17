import { ANIMATED_ICON_NAMES, type AnimatedIconName, type AnimatedIconSetting } from './types';

/** Holds the icon selected for the current session. */
export class AnimatedIconState {
  private icon: AnimatedIconName | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly random: () => number = Math.random) {}

  getIcon(): AnimatedIconName | undefined {
    return this.icon;
  }

  /** Resolves the setting for a new session and notifies even if the selection stays the same. */
  resetSession(setting: AnimatedIconSetting | undefined): void {
    this.update(setting, true);
  }

  select(setting: AnimatedIconSetting | undefined): void {
    this.update(setting, false);
  }

  private update(setting: AnimatedIconSetting | undefined, force: boolean): void {
    const icon = setting === 'random' ? this.pickRandomIcon() : setting;
    if (!force && icon === this.icon) return;
    this.icon = icon;
    for (const listener of this.listeners) listener();
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private pickRandomIcon(): AnimatedIconName {
    const index = Math.min(ANIMATED_ICON_NAMES.length - 1, Math.floor(this.random() * ANIMATED_ICON_NAMES.length));
    return ANIMATED_ICON_NAMES[index] ?? 'ruby';
  }
}
