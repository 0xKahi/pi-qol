import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { ListTab, ModalDialog, type ModalLayout, presentModal, VimNavigationScheme } from '../../libs/modal';
import { buildTreeModel, getVisibleRows } from './tree-model';
import { renderTreeRows } from './tree-tab';

export interface ActionMenuOptions {
  layout: ModalLayout;
  title: string;
  entryId: string;
  options: readonly string[];
}

export function openActionMenu(ctx: ExtensionContext, { layout, title, entryId, options }: ActionMenuOptions): Promise<string | undefined> {
  return presentModal<string | undefined>(ctx.ui, layout, (tui, theme, keybindings, done, frame) => {
    const model = buildTreeModel(ctx.sessionManager.getTree(), ctx.sessionManager.getLeafId(), {
      homeDir: process.env.HOME || process.env.USERPROFILE,
      windowsPaths: process.platform === 'win32',
    });
    const entry = getVisibleRows(model, { filter: 'all' }).find(row => row.id === entryId);
    const tab = new (class extends ListTab<string> {
      override render(width: number, height: number | undefined): string[] {
        const choices = super.render(width, height);
        return entry ? [...renderTreeRows(theme, [entry], width, 0), '', ...choices] : choices;
      }
    })(theme, {
      label: '', // No visible tab label in this single-list menu.
      items: options,
      wrap: true,
      renderRow: (option, selected) => (selected ? theme.fg('accent', '→ ') + theme.fg('accent', option) : `  ${option}`),
      onConfirm: option => dialog.complete(option),
    });
    const dialog = new ModalDialog<string | undefined>(tui, theme, keybindings, {
      tabs: [tab],
      frame,
      title: theme.fg('customMessageLabel', theme.bold(title)),
      navigation: new VimNavigationScheme(),
      cancelValue: undefined,
      onComplete: done,
    });
    return dialog;
  });
}
