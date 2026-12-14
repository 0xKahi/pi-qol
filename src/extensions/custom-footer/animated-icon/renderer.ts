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
  /** Previous fullscreen screen lines; [] after a reset, undefined when unavailable. */
  screenLines?: () => readonly string[] | undefined;
  scheduler?: Scheduler;
  icons?: AnimatedIconRegistry;
};

type LoadState = 'unrequested' | 'pending' | 'ready' | 'failed';

export class AnimatedIconRenderer {
  private slot = new KittyImageSlot();
  /** Inline deletions for superseded images, replayed until a displayed screen contains them. */
  private readonly retired = new Set<string>();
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
  /** Upload evidence for the current selection and fullscreen layout. */
  private evidence: { layout: string; pending: string | undefined; confirmed: boolean } | undefined;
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
      if (!(this.options.fullscreen?.() ?? false)) {
        // Regular screen: pi-tui deletes image data on redraw, so always replay the complete upload.
        this.invalidate();
        return { escape: this.outstandingCleanup() + this.slot.uploadAnimation(frames, delaysMs, working), columns: ICON_COLUMNS };
      }
      return { escape: this.fullscreenAnimation(frames, delaysMs, working), columns: ICON_COLUMNS };
    }

    const frame = frames[this.frame];
    if (!frame) return this.hide();
    // Placing a single frame drops the slot's native upload, so native evidence must not survive it.
    this.invalidate();
    this.scheduleNextFrame();
    return { escape: this.outstandingCleanup() + this.slot.place(frame, { columns: ICON_COLUMNS, rows: 1 }), columns: ICON_COLUMNS };
  }

  /** Re-upload native animation frames on the next render. */
  invalidate(): void {
    this.evidence = undefined;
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
    this.invalidate();
    // Release retired images along with the active one in a single teardown write.
    const deletion = this.takeRetired() + this.slot.clearInline();
    if (deletion) this.options.write(deletion);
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
    this.invalidate();
    this.clearTimer();
    return { escape: this.hideCleanup(), columns: 0 };
  }

  /**
   * Pi can discard renders, so a generated upload only counts once it appears in the previous screen:
   * unsent/pending renders carry the complete upload; confirmed renders only place and set playback.
   */
  private fullscreenAnimation(frames: readonly string[], delaysMs: readonly number[], working: boolean): string {
    const layout = `fs:${this.lastWidth}x${this.options.rows?.() ?? 0}`;
    if (this.evidence?.layout !== layout) this.invalidate();
    const snapshot = this.options.screenLines?.();
    if (!snapshot) {
      // Nothing can confirm an upload or cleanup without a snapshot: send the complete animation every time
      // and keep outstanding cleanup until a snapshot shows it or teardown releases it.
      this.invalidate();
      return this.cleanup() + this.slot.uploadAnimation(frames, delaysMs, working);
    }
    if (snapshot.length === 0) this.invalidate();
    const displays = (sequence: string) => snapshot.some(line => line.includes(sequence));
    this.settleRetired(snapshot);

    const evidence = this.evidence;
    if (evidence?.confirmed) return this.cleanup() + this.slot.placeAnimation(working);
    if (evidence?.pending !== undefined && displays(evidence.pending)) {
      evidence.pending = undefined;
      evidence.confirmed = true;
      return this.cleanup() + this.slot.placeAnimation(working);
    }

    let sequence = this.slot.uploadAnimation(frames, delaysMs, working);
    if (displays(sequence)) {
      // Identical bytes from an earlier upload are already on screen: they cannot confirm this one, so use a fresh image ID.
      this.retire();
      sequence = this.slot.uploadAnimation(frames, delaysMs, working);
    }
    this.evidence = { layout, pending: sequence, confirmed: false };
    return this.cleanup() + sequence;
  }

  /** Cleanup for a hidden icon; native fullscreen retires the slot and replays cleanup until it is displayed or torn down. */
  private hideCleanup(): string {
    if (this.native() && (this.options.fullscreen?.() ?? false)) {
      const snapshot = this.options.screenLines?.();
      if (snapshot) this.settleRetired(snapshot);
      // A returning icon gets a fresh image, so replayed cleanup can never delete its new placement.
      this.retire();
      return this.cleanup();
    }
    // Regular/timer hide: the slot's own deletion is one-shot; any outstanding retired cleanup is kept, not discarded.
    return this.outstandingCleanup() + this.slot.clearInline();
  }

  /** Retired cleanup for non-fullscreen output: settles against a snapshot when one exists, never drops unconfirmed entries. */
  private outstandingCleanup(): string {
    if (this.retired.size === 0) return '';
    const snapshot = this.options.screenLines?.();
    if (snapshot) this.settleRetired(snapshot);
    return this.cleanup();
  }

  private settleRetired(snapshot: readonly string[]): void {
    for (const deletion of this.retired) if (snapshot.some(line => line.includes(deletion))) this.retired.delete(deletion);
  }

  /** Replace a placed slot, keeping the old image's deletion for later output. */
  private retire(): void {
    const deletion = this.slot.clearInline();
    if (!deletion) return;
    this.retired.add(deletion);
    this.slot = new KittyImageSlot();
  }

  private cleanup(): string {
    return [...this.retired].join('');
  }

  private takeRetired(): string {
    const cleanup = this.cleanup();
    this.retired.clear();
    return cleanup;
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
