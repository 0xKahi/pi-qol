import type { Theme } from '@earendil-works/pi-coding-agent';
import { type Component, type Focusable, matchesKey } from '@earendil-works/pi-tui';
import { ListNavigator, padLine } from '../../libs/modal';
import { FILTER_MODES, type FilterMode } from './tree-model';

export class FilterPicker implements Component, Focusable {
  focused = false;
  private readonly navigation = new ListNavigator(FILTER_MODES.length, FILTER_MODES.length, FILTER_MODES.length, { wrap: true });

  constructor(
    private readonly theme: Theme,
    private readonly active: FilterMode,
    private readonly onApply: (filter: FilterMode) => void,
    private readonly onDismiss: () => void,
  ) {
    this.navigation.moveTo(FILTER_MODES.indexOf(active));
  }

  invalidate(): void {}

  handleInput(data: string): void {
    if (matchesKey(data, 'j') || matchesKey(data, 'down') || matchesKey(data, 'ctrl+j')) this.navigation.moveBy(1);
    else if (matchesKey(data, 'k') || matchesKey(data, 'up') || matchesKey(data, 'ctrl+k')) this.navigation.moveBy(-1);
    else if (matchesKey(data, 'escape') || matchesKey(data, 'ctrl+f')) this.onDismiss();
    else if (matchesKey(data, 'enter')) this.onApply(FILTER_MODES[this.navigation.selected] ?? this.active);
  }

  render(width: number): string[] {
    const inner = Math.max(1, width - 2);
    const border = (text: string) => this.theme.fg('border', text);
    const side = border('│');
    const line = (body: string) => `${side}${body}${side}`;
    const rule = '─'.repeat(inner);
    return [
      border(`╭${rule}╮`),
      line(padLine(this.theme.bold(' Filter mode'), inner)),
      ...FILTER_MODES.map((mode, index) => {
        const selected = index === this.navigation.selected;
        const prefix = selected ? this.theme.fg('accent', '→ ') : '  ';
        const text = selected ? this.theme.fg('accent', mode) : mode;
        const mark = mode === this.active ? this.theme.fg('success', ' ✓') : '';
        return line(padLine(prefix + text + mark, inner));
      }),
      border(`╰${rule}╯`),
    ];
  }
}
