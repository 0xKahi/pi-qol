import { ICON_COLUMNS, KittyImageSlot } from '../../../libs/terminal-image';
import type { AgentActivityState } from '../agent-activity-state';
import type { AnimatedIconState } from './animated-icon-state';
import { type AnimatedIconRegistry, animatedIcons } from './icons';
import type { AnimatedIconFrames, AnimatedIconName } from './types';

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
  icons?: AnimatedIconRegistry;
};

type LoadState = 'unrequested' | 'pending' | 'ready' | 'failed';

export class AnimatedIconRenderer {
  private readonly slot = new KittyImageSlot();
  private readonly unsubscribeActivity: () => void;
  private readonly unsubscribeIcon: () => void;
  private readonly scheduler: Scheduler;
  private readonly registry: AnimatedIconRegistry;
  private icon: AnimatedIconName | undefined;
  private frames: AnimatedIconFrames | undefined;
  private loadState: LoadState = 'unrequested';
  /** Identity of the current selection; bumped on every reset, clear and dispose so late loads are ignored. */
  private requestId = 0;
  private frame = 0;
  private timer: Timer | undefined;
  private visible = false;
  private uploaded = false;
  private uploadedLayout: string | undefined;
  private lastWidth: number | undefined;
  private disposed = false;

  constructor(private readonly options: RendererOptions) {
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.registry = options.icons ?? animatedIcons;
    this.select(options.iconState.getIcon());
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
      const mayBeVisible = this.mayBeVisible();
      this.select(options.iconState.getIcon());
      this.resetFrame();
      this.invalidate();
      this.visible = false;
      if ((this.icon || previousIcon) && this.slot.supported() && mayBeVisible) options.requestRender();
    });
  }

  prefix(width: number): { escape: string; columns: number } {
    const icon = this.icon;
    this.lastWidth = width;
    if (this.disposed || !icon || !this.slot.supported() || width <= 3) return this.hide();

    // Frames not ready: use the inline cleanup path without a placeholder, reserved columns or timer.
    const loaded = this.ensureFrames(icon);
    if (!loaded) return this.hide();

    this.visible = true;
    const { frames, delaysMs } = loaded;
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

  /** Drop any pending load so its completion is ignored; a later eligible prefix may start a fresh request. */
  cancelPending(): void {
    this.requestId++;
    if (this.loadState === 'pending') this.loadState = 'unrequested';
  }

  /** Stop timers and delete the placed image; the renderer stays usable. */
  clear(): void {
    this.cancelPending();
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

  private select(icon: AnimatedIconName | undefined): void {
    this.requestId++;
    this.icon = icon;
    this.frames = icon ? this.registry.get(icon) : undefined;
    this.loadState = this.frames ? 'ready' : 'unrequested';
  }

  /** Returns ready frames, starting at most one request for the current selection. */
  private ensureFrames(icon: AnimatedIconName): AnimatedIconFrames | undefined {
    if (this.frames) return this.frames;
    if (this.loadState !== 'unrequested') return undefined;

    this.loadState = 'pending';
    const requestId = this.requestId;
    this.registry.load(icon).then(
      frames => this.onLoaded(requestId, frames),
      () => this.onFailed(requestId),
    );
    return undefined;
  }

  private onLoaded(requestId: number, frames: AnimatedIconFrames): void {
    if (this.disposed || requestId !== this.requestId) return;
    this.frames = frames;
    this.loadState = 'ready';
    // Hidden placement is expected while pending, so only support and the last measured width gate the repaint.
    if (this.slot.supported() && this.lastWidth !== undefined && this.lastWidth > 3) this.options.requestRender();
  }

  private onFailed(requestId: number): void {
    if (this.disposed || requestId !== this.requestId) return;
    this.loadState = 'failed';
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
    if (this.disposed || this.timer !== undefined || !activity.isWorking() || !this.icon || !this.frames) return;
    if (!this.canRender() || this.native()) return;

    const { frames, delaysMs } = this.frames;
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
