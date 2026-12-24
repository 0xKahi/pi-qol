import type { Theme } from '@earendil-works/pi-coding-agent';
import { Input, matchesKey } from '@earendil-works/pi-tui';
import { type Hint, type ModalLayer, singleLine } from '../../libs/modal';

/** A capturing label prompt; the owning dialog pops the inactive layer on completion. */
export class LabelEditor implements ModalLayer {
  private readonly input = new Input();
  private active = true;

  constructor(
    private readonly theme: Theme,
    label: string | undefined,
    onSave: (label: string | undefined) => void,
    onClose: () => void,
  ) {
    this.input.setValue(label ?? '');
    this.input.onSubmit = value => {
      this.release();
      try {
        onSave(value.trim() || undefined);
      } finally {
        onClose();
      }
    };
    this.input.onEscape = () => {
      this.release();
      onClose();
    };
  }

  set focused(value: boolean) {
    this.input.focused = value && this.active;
  }

  private release(): void {
    this.active = false;
    this.focused = false;
  }

  capturesInput(): boolean {
    return this.active;
  }

  handleNavigation(): void {}

  handleInput(data: string): void {
    if (matchesKey(data, 'escape')) this.input.onEscape?.();
    else if (matchesKey(data, 'enter')) this.input.onSubmit?.(this.input.getValue());
    else this.input.handleInput(data);
  }

  render(width: number, height?: number): string[] {
    const input = this.input.render(width);
    // Keep the editable line when there is no room for the prompt.
    if (height !== undefined && height <= input.length) return input;
    return [singleLine(this.theme.fg('muted', 'Label (empty to remove):'), width), ...input];
  }

  invalidate(): void {
    this.input.invalidate();
  }

  hints(): Hint[] {
    return [
      ['Enter', 'Save'],
      ['Esc', 'Cancel'],
    ];
  }
}
