import { allocateImageId, deleteKittyImage, encodeKitty, getCapabilities } from '@earendil-works/pi-tui';
import type { AgentActivityState } from '../agent-activity-state';
import type { AnimatedIconState } from './animated-icon-state';
import { ANIMATED_ICONS } from './icons';
import type { AnimatedIconName } from './types';

type Timer = ReturnType<typeof setTimeout>;
type Scheduler = {
  setTimeout(callback: () => void, delayMs: number): Timer;
  clearTimeout(timer: Timer): void;
};

const defaultScheduler: Scheduler = {
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: timer => clearTimeout(timer),
};

type RendererOptions = {
  activity: AgentActivityState;
  iconState: AnimatedIconState;
  requestRender: () => void;
  write: (data: string) => void;
  scheduler?: Scheduler;
};

export class AnimatedIconRenderer {
  private readonly imageId = allocateImageId();
  private readonly unsubscribeActivity: () => void;
  private readonly unsubscribeIcon: () => void;
  private readonly scheduler: Scheduler;
  private icon: AnimatedIconName | undefined;
  private frame = 0;
  private timer: Timer | undefined;
  private placed = false;
  private disposed = false;

  constructor(private readonly options: RendererOptions) {
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.icon = options.iconState.getIcon();
    this.unsubscribeActivity = options.activity.onChange(() => {
      if (options.activity.isWorking()) {
        this.scheduleNextFrame();
      } else {
        this.resetFrame();
        if (this.icon) options.requestRender();
      }
    });
    this.unsubscribeIcon = options.iconState.onChange(() => {
      const previousIcon = this.icon;
      this.icon = options.iconState.getIcon();
      this.resetFrame();
      if (this.icon || previousIcon) options.requestRender();
      this.scheduleNextFrame();
    });
    this.scheduleNextFrame();
  }

  prefix(): string {
    if (this.disposed || !this.icon || getCapabilities().images !== 'kitty') return '';

    const frame = ANIMATED_ICONS[this.icon].frames[this.frame];
    if (!frame) return '';
    this.placed = true;
    return encodeKitty(frame, { columns: 2, rows: 1, imageId: this.imageId, moveCursor: false });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearTimer();
    this.unsubscribeActivity();
    this.unsubscribeIcon();
    if (this.placed) this.options.write(deleteKittyImage(this.imageId));
  }

  private scheduleNextFrame(): void {
    const { activity, requestRender } = this.options;
    if (this.disposed || this.timer !== undefined || !activity.isWorking() || !this.icon) return;

    const { frames, delaysMs } = ANIMATED_ICONS[this.icon];
    const delayMs = delaysMs[this.frame];
    if (delayMs === undefined) return;

    this.timer = this.scheduler.setTimeout(() => {
      this.timer = undefined;
      this.frame = (this.frame + 1) % frames.length;
      requestRender();
      this.scheduleNextFrame();
    }, delayMs);
  }

  private resetFrame(): void {
    this.clearTimer();
    this.frame = 0;
  }

  private clearTimer(): void {
    if (this.timer === undefined) return;
    this.scheduler.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
