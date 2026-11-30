import { type MiniVimInput, PiMiniVim } from '@0xkahi/pi-vim-keys/mini';
import type { Theme } from '@earendil-works/pi-coding-agent';
import { matchesKey, type TUI } from '@earendil-works/pi-tui';
import type { Hint, ModalFilterControl, NavigationAction } from '../../libs/modal';

type RowStep = Extract<NavigationAction, 'step-forward' | 'step-back'>;

/** Mini Vim filter with mode-specific row navigation and footer hints. */
export class MiniVimFilterControl implements ModalFilterControl {
  public constructor(
    private readonly input: MiniVimInput,
    private readonly onNavigate: (action: RowStep) => void,
  ) {}

  public get focused(): boolean {
    return this.input.focused;
  }

  public set focused(value: boolean) {
    this.input.focused = value;
  }

  public handleInput(data: string): boolean {
    // In Insert, legacy LF belongs to Ctrl+J even if the terminal sends it
    // for Enter too. CR and encoded Enter still go to Mini Vim for submit.
    if (this.input.getMode() === 'insert') {
      if (matchesKey(data, 'ctrl+j')) {
        this.onNavigate('step-forward');
        return true;
      }
      if (matchesKey(data, 'ctrl+k')) {
        this.onNavigate('step-back');
        return true;
      }
    }
    return this.input.handleInput(data);
  }

  public handleEscape(): boolean {
    return this.input.handleEscape();
  }

  public getValue(): string {
    return this.input.getValue();
  }

  public render(width: number): string[] {
    return this.input.render(width);
  }

  public invalidate(): void {
    this.input.invalidate();
  }

  public dispose(): void {
    this.input.dispose();
  }

  // The generic Enter/Tab hints come from the tab and dialog; only mode hints are added here.
  public hints(): Hint[] {
    if (this.input.getMode() === 'normal') {
      return [
        ['i', 'Edit'],
        ['j/k', 'Navigate'],
      ];
    }
    if (this.input.getMode() === 'insert') {
      return [
        ['Ctrl+j/Ctrl+k', 'Navigate'],
        ['Esc', 'Normal'],
      ];
    }
    return [['Esc', 'Normal']];
  }

  public fallbackAction(data: string): NavigationAction | undefined {
    if (this.input.getMode() !== 'normal') return undefined;
    if (matchesKey(data, 'j')) return 'step-forward';
    if (matchesKey(data, 'k')) return 'step-back';
    return undefined;
  }
}

/** Create one factory and one mode-prefixed input per picker opening. */
export function createMiniVimFilter(
  tui: TUI,
  theme: Theme,
  options: { cwd?: string; initialText: string; onChange: (text: string) => void; onSubmit: () => void; onNavigate: (action: RowStep) => void },
): MiniVimFilterControl {
  const factory = PiMiniVim.create({ tui, theme, cwd: options.cwd });
  return new MiniVimFilterControl(
    factory.createInput({ modePrefix: true, initialText: options.initialText, onChange: options.onChange, onSubmit: options.onSubmit }),
    options.onNavigate,
  );
}
