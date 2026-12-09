import { allocateImageId, deleteKittyImage, encodeKitty, getCapabilities } from '@earendil-works/pi-tui';

export class KittyImageSlot {
  private readonly imageId = allocateImageId();
  private readonly escapes = new Map<string, Map<string, string>>();
  private placed = false;

  supported(): boolean {
    return getCapabilities().images === 'kitty';
  }

  place(base64: string, { columns, rows }: { columns: number; rows: number }): string {
    let sizes = this.escapes.get(base64);
    if (!sizes) {
      sizes = new Map();
      this.escapes.set(base64, sizes);
    }

    const size = `${columns}:${rows}`;
    let placement = sizes.get(size);
    if (placement === undefined) {
      placement = encodeKitty(base64, { columns, rows, imageId: this.imageId, moveCursor: false });
      sizes.set(size, placement);
    }

    this.placed = true;
    return placement;
  }

  dispose(write: (data: string) => void): void {
    if (!this.placed) return;
    write(deleteKittyImage(this.imageId));
    this.placed = false;
  }
}
