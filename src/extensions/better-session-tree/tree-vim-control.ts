import { type MiniVimInput, PiMiniVim } from '@0xkahi/pi-vim-keys/mini';
import type { Theme } from '@earendil-works/pi-coding-agent';
import { matchesKey, type TUI, type TuiMouseEvent, type TuiMouseEventResult } from '@earendil-works/pi-tui';
import type { Hint, ModalFilterControl, NavigationAction } from '../../libs/modal';

type Move = Extract<NavigationAction, 'step-forward' | 'step-back' | 'page-forward' | 'page-back' | 'first' | 'last'>;

export interface TreeVimActions {
  move(action: Move): void;
  jump(): void;
  openFilters(): void;
  copy(): void;
  fold(direction: 'up' | 'down'): void;
  editLabel(): void;
  toggleTimestamps(): void;
}

export class TreeVimControl implements ModalFilterControl {
  constructor(
    private readonly input: MiniVimInput,
    private readonly actions: TreeVimActions,
  ) {}

  get focused(): boolean {
    return this.input.focused;
  }

  set focused(value: boolean) {
    this.input.focused = value;
  }

  getValue(): string {
    return this.input.getValue();
  }

  render(width: number): string[] {
    return this.input.render(width);
  }

  invalidate(): void {
    this.input.invalidate();
  }

  dispose(): void {
    this.input.dispose();
  }

  handleEscape(): boolean {
    return this.input.handleEscape();
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    return this.input.handleMouse(event);
  }

  handleInput(data: string): boolean {
    // Raw LF is Ctrl+J in legacy terminals. CR and encoded Enter submit.
    if (matchesKey(data, 'ctrl+j') || matchesKey(data, 'down')) this.actions.move('step-forward');
    else if (matchesKey(data, 'ctrl+k') || matchesKey(data, 'up')) this.actions.move('step-back');
    else if (matchesKey(data, 'ctrl+d') || matchesKey(data, 'pageDown')) this.actions.move('page-forward');
    else if (matchesKey(data, 'ctrl+u') || matchesKey(data, 'pageUp')) this.actions.move('page-back');
    else if (this.input.getMode() === 'normal') {
      if (matchesKey(data, 'ctrl+left')) this.actions.fold('up');
      else if (matchesKey(data, 'ctrl+right')) this.actions.fold('down');
      else if ((data === 'G' || matchesKey(data, 'shift+g')) && this.input.getPendingKey() === null) this.actions.move('last');
      else if (matchesKey(data, 'y') && this.input.getPendingKey() === null) this.actions.copy();
      else if (data === 'L' || matchesKey(data, 'shift+l')) this.actions.editLabel();
      else if (data === 'T' || matchesKey(data, 'shift+t')) this.actions.toggleTimestamps();
      else if (matchesKey(data, '/')) this.input.setMode('insert');
      else return this.input.handleInput(data);
    } else return this.input.handleInput(data);
    return true;
  }

  fallbackAction(data: string): NavigationAction | undefined {
    if (this.input.getMode() !== 'normal') return undefined;
    if (matchesKey(data, 'j')) return 'step-forward';
    if (matchesKey(data, 'k')) return 'step-back';
    if (matchesKey(data, 'q')) return 'dismiss';
    return undefined;
  }

  hints(): Hint[] {
    switch (this.input.getMode()) {
      case 'normal':
        return [
          ['j/k', 'Navigate'],
          ['gg/G', 'Top/Bottom'],
          ['i or /', 'Insert'],
          ['␣j', 'Jump'],
          ['␣of', 'Filters'],
          ['Esc', 'Close'],
          ['q', 'Quit'],
          ['Enter', 'Select'],
          ['Ctrl+Left/Right', 'Fold'],
          ['Shift+L', 'Label'],
          ['Shift+T', 'Timestamps'],
          ['y', 'Copy'],
        ];
      case 'insert':
        return [
          ['Ctrl+J/Ctrl+K', 'Navigate'],
          ['Esc', 'Normal'],
          ['Enter', 'Select'],
        ];
      default:
        return [['Esc', 'Normal']];
    }
  }
}

export function createTreeVimControl(
  tui: TUI,
  theme: Theme,
  options: { cwd: string; query: string; onChange(text: string): void; onSubmit(): void; actions: TreeVimActions },
): TreeVimControl {
  const factory = PiMiniVim.create({ tui, theme, cwd: options.cwd });
  return new TreeVimControl(
    factory.createInput({
      modePrefix: true,
      initialText: options.query,
      onChange: options.onChange,
      onSubmit: options.onSubmit,
      keybinds: { '<leader>j': options.actions.jump, '<leader>of': options.actions.openFilters },
      interceptNormalSequence: ({ leader, seqKey }) => {
        if (leader !== 'g' || seqKey !== 'g') return false;
        options.actions.move('first');
        return true;
      },
    }),
    options.actions,
  );
}
