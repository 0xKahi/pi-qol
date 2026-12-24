import { copyToClipboard, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { matchesKey, type TUI, type TuiMouseEvent, type TuiMouseEventResult } from '@earendil-works/pi-tui';
import { ModalDialog, type ModalLayout, PiKeybindingsScheme, presentModal } from '../../libs/modal';
import { FilterPicker } from './filter-picker';
import { LabelEditor } from './label-editor';
import * as transcriptJump from './transcript-jump';
import { buildTreeModel, type FilterMode, getEntryCopyText } from './tree-model';
import { TreeTab } from './tree-tab';
import { createTreeVimControl } from './tree-vim-control';

export interface TreeSnapshot {
  selectedId: string | null;
  filter: FilterMode;
  query: string;
  folded: ReadonlySet<string>;
}

export interface TreeDialogSelection {
  entryId: string;
  snapshot: TreeSnapshot;
  tui: TUI;
}

export interface OpenTreeDialogOptions {
  layout: ModalLayout;
  /** Whole-dialog cap as a fraction of terminal rows. */
  maxHeight: number;
  initialFilter: FilterMode;
  snapshot?: TreeSnapshot;
}

type Clipboard = (text: string) => void | Promise<void>;
type Result = TreeDialogSelection | undefined;

/** Injectable variant for tests and hosts with their own clipboard or transcript jump service. */
export function createTreeDialogOpener(clipboard: Clipboard, jump: Pick<typeof transcriptJump, 'scrollTo'> = transcriptJump): typeof openTreeDialog {
  return (pi, ctx, { layout, maxHeight, initialFilter, snapshot }) =>
    presentModal<Result>(ctx.ui, layout, (tui, theme, keybindings, done, frame) => {
      const readModel = () =>
        buildTreeModel(ctx.sessionManager.getTree(), ctx.sessionManager.getLeafId(), {
          homeDir: process.env.HOME || process.env.USERPROFILE,
          windowsPaths: process.platform === 'win32',
        });
      let disposed = false;
      let pickerHandle: ReturnType<TUI['showOverlay']> | undefined;
      let labelEditor: LabelEditor | undefined;
      const tab = new TreeTab(theme, readModel(), {
        initialFilter,
        snapshot,
        onConfirm: entryId => dialog.complete({ entryId, snapshot: tab.snapshot(), tui }),
      });

      function closePicker() {
        if (!pickerHandle) return;
        const handle = pickerHandle;
        pickerHandle = undefined;
        handle.hide();
        tui.requestRender();
      }

      function openFilters() {
        if (disposed || pickerHandle) return;
        const picker = new FilterPicker(
          theme,
          tab.currentFilter,
          filter => {
            tab.setFilter(filter);
            closePicker();
          },
          closePicker,
        );
        pickerHandle = tui.showOverlay(picker, { anchor: 'center', width: 32 });
      }

      function jumpSelected() {
        const row = tab.selectedRow;
        if (row && !jump.scrollTo(tui, transcriptJump.readJumpTarget(ctx.sessionManager, row.id))) {
          dialog.showNotice('Cannot jump to this message', 'warning', 3000);
        }
      }

      function editLabel() {
        const row = tab.selectedRow;
        if (!row || labelEditor) return;
        labelEditor = new LabelEditor(
          theme,
          row.label,
          label => {
            try {
              pi.setLabel(row.id, label);
              tab.setModel(readModel());
            } catch (error) {
              dialog.showNotice(`Label save failed: ${error instanceof Error ? error.message : String(error)}`, 'error', 5000);
            }
          },
          () => {
            // After capture releases, route one Esc through the shell to pop
            // just the layer. The shell keeps the dialog and its query open.
            dialog.handleInput('\x1b');
            labelEditor = undefined;
            control.focused = dialog.focused;
          },
        );
        control.focused = false;
        labelEditor.focused = dialog.focused;
        tab.pushLayer(labelEditor);
      }

      async function copySelected() {
        const row = tab.selectedRow;
        const text = row ? getEntryCopyText(row.node) : undefined;
        if (!text) {
          dialog.showNotice('Nothing to copy', 'warning', 3000);
          return;
        }
        try {
          await clipboard(text);
          if (!disposed) dialog.showNotice('Copied to clipboard', 'success', 3000);
        } catch (error) {
          if (!disposed) dialog.showNotice(`Copy failed: ${error instanceof Error ? error.message : String(error)}`, 'error', 5000);
        }
      }

      const control = createTreeVimControl(tui, theme, {
        cwd: ctx.cwd,
        query: snapshot?.query ?? '',
        onChange: query => dialog.setQuery(query),
        onSubmit: () => dialog.confirmActive(),
        actions: {
          move: action => tab.handleNavigation(action),
          jump: jumpSelected,
          openFilters,
          copy: () => void copySelected(),
          fold: direction => tab.fold(direction),
          editLabel,
          toggleTimestamps: () => tab.toggleTimestamps(),
        },
      });

      const piScheme = new PiKeybindingsScheme(keybindings);
      const dialog = new (class extends ModalDialog<Result> {
        override get focused(): boolean {
          return super.focused;
        }

        override set focused(value: boolean) {
          if (disposed) return;
          super.focused = value;
          if (labelEditor) {
            control.focused = false;
            labelEditor.focused = value;
          }
        }

        override handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
          // The tree stays visible around the picker but must not act or take focus.
          // Let an earlier drag finish.
          if (pickerHandle && event.type !== 'drag' && event.type !== 'release') return undefined;
          return super.handleMouse(event);
        }

        override dispose(): void {
          if (disposed) return;
          disposed = true;
          super.focused = false;
          if (labelEditor) labelEditor.focused = false;
          closePicker();
          super.dispose();
        }
      })(tui, theme, keybindings, {
        tabs: [tab],
        title: 'Better Session Tree',
        frame,
        maxHeight,
        mouseRegions: true,
        filter: { control },
        navigation: {
          consume: data => {
            if (matchesKey(data, 'escape')) return { handled: true, action: 'dismiss' };
            if (matchesKey(data, 'enter')) return { handled: true, action: 'confirm' };
            return piScheme.consume(data);
          },
          reset: () => piScheme.reset(),
          hints: () => [],
        },
        cancelValue: undefined,
        onComplete: result => {
          if (disposed) return;
          dialog.dispose();
          done(result);
        },
      });
      return dialog;
    });
}

export function openTreeDialog(pi: ExtensionAPI, ctx: ExtensionContext, options: OpenTreeDialogOptions): Promise<TreeDialogSelection | undefined> {
  return createTreeDialogOpener(copyToClipboard)(pi, ctx, options);
}
