import { ICON_COLUMNS, KittyImageSlot } from '../../../libs/terminal-image';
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
  fullscreen?: () => boolean;
  rows?: () => number;
  screenReset?: () => boolean;
  scheduler?: Scheduler;
};

export class AnimatedIconRenderer {
  private readonly slot = new KittyImageSlot();
  private readonly unsubscribeActivity: () => void;
  private readonly unsubscribeIcon: () => void;
  private readonly scheduler: Scheduler;
  private icon: AnimatedIconName | undefined;
  private frame = 0;
  private timer: Timer | undefined;
  private visible = false;
  private uploaded = false;
  private uploadedLayout: string | undefined;
  private lastWidth: number | undefined;
  private disposed = false;

  constructor(private readonly options: RendererOptions) {
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.icon = options.iconState.getIcon();
    this.unsubscribeActivity = options.activity.onChange(() => {
      if (this.native()) {
        if (this.icon && this.visible) options.requestRender();
        return;
      }
      if (options.activity.isWorking()) {
        this.scheduleNextFrame();
      } else {
        this.resetFrame();
        if (this.icon && this.canRender()) options.requestRender();
      }
    });
    this.unsubscribeIcon = options.iconState.onChange(() => {
      const previousIcon = this.icon;
      this.icon = options.iconState.getIcon();
      this.resetFrame();
      this.uploaded = false;
      if ((this.icon || previousIcon) && this.slot.supported() && this.mayBeVisible()) options.requestRender();
      this.scheduleNextFrame();
    });
  }

  prefix(width: number): { escape: string; columns: number } {
    const icon = this.icon;
    this.lastWidth = width;
    if (this.disposed || !icon || !this.slot.supported() || width <= 3) return this.hide();

    this.visible = true;
    const { frames, delaysMs } = ANIMATED_ICONS[icon];
    if (this.native()) {
      const working = this.options.activity.isWorking();
      const fullscreen = this.options.fullscreen?.() ?? false;
      const layout = `${width}x${this.options.rows?.() ?? 0}`;
      // Regular screen: pi-tui deletes image data on redraw, so always replay the complete upload.
      // Fullscreen: placements survive until layout changes or pi-tui resets its screen state (e.g. force redraw).
      const screenReset = this.options.screenReset?.() ?? false;
      const reuse = fullscreen && !screenReset && this.uploaded && this.uploadedLayout === `fs:${layout}`;
      const placement = reuse ? this.slot.placeAnimation(working) : this.slot.uploadAnimation(frames, delaysMs, working);
      this.uploaded = fullscreen;
      this.uploadedLayout = fullscreen ? `fs:${layout}` : undefined;
      return { escape: placement, columns: ICON_COLUMNS };
    }

    const frame = frames[this.frame];
    if (!frame) return this.hide();
    this.scheduleNextFrame();
    return { escape: this.slot.place(frame, { columns: ICON_COLUMNS, rows: 1 }), columns: ICON_COLUMNS };
  }

  /** Re-upload native animation frames on the next render. */
  invalidate(): void {
    this.uploaded = false;
    this.uploadedLayout = undefined;
  }

  /** Stop timers and delete the placed image; the renderer stays usable. */
  clear(): void {
    this.clearTimer();
    this.visible = false;
    this.uploaded = false;
    this.uploadedLayout = undefined;
    this.slot.dispose(data => this.options.write(data));
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    this.unsubscribeActivity();
    this.unsubscribeIcon();
  }

  private mayBeVisible(): boolean {
    return this.visible || this.lastWidth === undefined || this.lastWidth > 3;
  }

  private hide(): { escape: string; columns: number } {
    this.visible = false;
    this.uploaded = false;
    this.uploadedLayout = undefined;
    this.clearTimer();
    return { escape: this.slot.clearInline(), columns: 0 };
  }

  private native(): boolean {
    return this.slot.supported() && this.slot.supportsNativeAnimation();
  }

  private canRender(): boolean {
    return this.visible && this.slot.supported();
  }

  private scheduleNextFrame(): void {
    const { activity, requestRender } = this.options;
    if (this.disposed || this.timer !== undefined || !activity.isWorking() || !this.icon) return;
    if (!this.canRender() || this.native()) return;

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
