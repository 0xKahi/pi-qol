import { allocateImageId, deleteKittyImage, encodeKitty, getCapabilities } from '@earendil-works/pi-tui';

export const ICON_COLUMNS = 2;

const CHUNK_SIZE = 4096;
const ESC = '\x1b';
const ST = `${ESC}\\`;

function control(params: string): string {
  return `${ESC}_G${params}${ST}`;
}

function advance(columns: number): string {
  return columns > 0 ? `${ESC}[${columns}C` : '';
}

/** Chunked Kitty command carrying a base64 payload (later chunks only carry `m`). */
function withPayload(params: string, data: string): string {
  if (data.length <= CHUNK_SIZE) return control(`${params};${data}`);
  let out = '';
  for (let offset = 0; offset < data.length; offset += CHUNK_SIZE) {
    const chunk = data.slice(offset, offset + CHUNK_SIZE);
    const more = offset + CHUNK_SIZE < data.length ? 1 : 0;
    out += control(offset === 0 ? `${params},m=${more};${chunk}` : `m=${more};${chunk}`);
  }
  return out;
}

function gap(ms: number): number {
  return Math.max(1, Math.round(Number.isFinite(ms) ? ms : 1));
}

export class KittyImageSlot {
  private readonly imageId = allocateImageId();
  private readonly escapes = new Map<string, Map<string, string>>();
  private placed = false;
  private uploaded = false;
  private lastUpload?: { frames: readonly string[]; delaysMs: readonly number[]; working: boolean; sequence: string };

  supported(): boolean {
    return getCapabilities().images === 'kitty';
  }

  /**
   * Conservative: only terminals known to implement Kitty animation (Kitty, Ghostty).
   * Multiplexers and other Kitty-graphics terminals win over inherited variables that
   * merely leaked from an outer terminal, and explicit non-Kitty overrides disable it.
   */
  supportsNativeAnimation(): boolean {
    if (!this.supported()) return false;
    const env = process.env;
    const termProgram = env.TERM_PROGRAM?.toLowerCase() ?? '';
    const term = env.TERM?.toLowerCase() ?? '';
    if (env.TMUX || term.startsWith('tmux') || term.startsWith('screen')) return false;
    if (['herdr', 'rex', 'orca', 'wezterm', 'warpterminal'].includes(termProgram)) return false;
    if (env.ORCA_IMAGE_PROTOCOL || env.WEZTERM_PANE || env.WARP_SESSION_ID || env.WARP_TERMINAL_SESSION_UUID) return false;
    return Boolean(
      env.KITTY_WINDOW_ID || termProgram === 'kitty' || termProgram === 'ghostty' || term.includes('ghostty') || env.GHOSTTY_RESOURCES_DIR,
    );
  }

  /** Transmit-and-place sequence followed by a cursor advance over the image columns. */
  place(base64: string, { columns, rows }: { columns: number; rows: number }): string {
    let sizes = this.escapes.get(base64);
    if (!sizes) {
      sizes = new Map();
      this.escapes.set(base64, sizes);
    }

    const size = `${columns}:${rows}`;
    let placement = sizes.get(size);
    if (placement === undefined) {
      placement = `${encodeKitty(base64, { columns, rows, imageId: this.imageId, moveCursor: false })}${advance(columns)}`;
      sizes.set(size, placement);
    }

    this.placed = true;
    this.uploaded = false;
    return placement;
  }

  /**
   * Upload all frames once (frame 1 transmitted and placed, the rest as animation frames),
   * then start or stop terminal-side playback. Includes the cursor advance.
   */
  uploadAnimation(frames: readonly string[], delaysMs: readonly number[], working: boolean): string {
    if (frames.length === 0 || frames.length !== delaysMs.length) {
      throw new Error('uploadAnimation requires equal, non-empty frames and delays');
    }
    const last = this.lastUpload;
    if (last && last.frames === frames && last.delaysMs === delaysMs && last.working === working) {
      this.placed = true;
      this.uploaded = true;
      return last.sequence;
    }

    const id = this.imageId;
    let sequence = encodeKitty(frames[0] as string, {
      columns: ICON_COLUMNS,
      rows: 1,
      imageId: id,
      moveCursor: false,
    });
    for (let i = 1; i < frames.length; i++) {
      sequence += withPayload(`a=f,f=100,q=2,i=${id},z=${gap(delaysMs[i] as number)}`, frames[i] as string);
    }
    sequence += control(`a=a,s=1,r=1,z=${gap(delaysMs[0] as number)},i=${id},q=2`);
    sequence += this.playback(working);
    sequence += advance(ICON_COLUMNS);

    this.lastUpload = { frames, delaysMs, working, sequence };
    this.placed = true;
    this.uploaded = true;
    return sequence;
  }

  /** Re-display the already uploaded animation (placement + play/stop + advance). */
  placeAnimation(working: boolean): string {
    if (!this.uploaded) throw new Error('placeAnimation called before uploadAnimation');
    this.placed = true;
    return control(`a=p,q=2,C=1,c=${ICON_COLUMNS},r=1,i=${this.imageId}`) + this.playback(working) + advance(ICON_COLUMNS);
  }

  /** Working: loop forever (v=1 is infinite; v=n loops n-1 times). Idle: stop on frame 1. */
  private playback(working: boolean): string {
    const id = this.imageId;
    return working ? control(`a=a,s=3,v=1,i=${id},q=2`) : control(`a=a,s=1,c=1,i=${id},q=2`);
  }

  /** Zero-width deletion to embed in a rendered line; empty unless something is placed. */
  clearInline(): string {
    if (!this.placed && !this.uploaded) return '';
    this.placed = false;
    this.uploaded = false;
    this.lastUpload = undefined;
    return deleteKittyImage(this.imageId);
  }

  dispose(write: (data: string) => void): void {
    const deletion = this.clearInline();
    if (deletion) write(deletion);
  }
}
