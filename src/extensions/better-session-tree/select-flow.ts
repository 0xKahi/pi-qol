import { type ExtensionAPI, type ExtensionCommandContext, SettingsManager } from '@earendil-works/pi-coding-agent';
import type { ModalLayout } from '../../libs/modal';
import type { openActionMenu } from './action-menu';
import * as transcriptJump from './transcript-jump';
import type { openTreeDialog, TreeSnapshot } from './tree-dialog';
import { FILTER_MODES, type FilterMode } from './tree-model';

const NO_SUMMARY = 'No summary';
const SUMMARIZE = 'Summarize';
const CUSTOM_SUMMARY = 'Summarize with custom prompt';
const NAVIGATE = 'Navigate here';
const JUMP = 'Jump to message';

interface TreeSettings {
  skipPrompt: boolean;
  initialFilter: FilterMode;
}

export interface BetterSessionTreeDeps {
  pi: ExtensionAPI;
  ctx: ExtensionCommandContext;
  layout: ModalLayout;
  openTree?: typeof openTreeDialog;
  selectAction?: typeof openActionMenu;
  jump?: Pick<typeof transcriptJump, 'canJump' | 'scrollTo'>;
  readSettings?: (cwd: string) => TreeSettings;
}

function readTreeSettings(cwd: string): TreeSettings {
  const settings = SettingsManager.create(cwd);
  const filter = settings.getTreeFilterMode();
  return {
    skipPrompt: settings.getBranchSummarySkipPrompt(),
    initialFilter: FILTER_MODES.find(mode => mode === filter) ?? 'default',
  };
}

function readJumpTarget(ctx: ExtensionCommandContext, entryId: string): transcriptJump.TranscriptJumpTarget {
  return { entryId, entry: ctx.sessionManager.getEntry(entryId), pathEntries: ctx.sessionManager.buildContextEntries() };
}

export async function runBetterSessionTree({
  pi,
  ctx,
  layout,
  openTree,
  selectAction = async (ctx, options) => (await import('./action-menu')).openActionMenu(ctx, options),
  jump = transcriptJump,
  readSettings = readTreeSettings,
}: BetterSessionTreeDeps): Promise<void> {
  let snapshot: TreeSnapshot | undefined;
  try {
    const open = openTree ?? (await import('./tree-dialog')).openTreeDialog;
    while (true) {
      const { skipPrompt, initialFilter } = readSettings(ctx.cwd);
      const selection = await open(pi, ctx, { layout, initialFilter, ...(snapshot ? { snapshot } : {}) });
      if (!selection) return;
      const { entryId, tui } = selection;
      snapshot = selection.snapshot;

      const canNavigate = entryId !== ctx.sessionManager.getLeafId();
      const offerSummary = canNavigate && !skipPrompt;
      const options = offerSummary ? [NO_SUMMARY, SUMMARIZE, CUSTOM_SUMMARY] : canNavigate ? [NAVIGATE] : [];
      if (jump.canJump(tui, readJumpTarget(ctx, entryId))) options.push(JUMP);
      if (options.length === 0) {
        ctx.ui.notify('Already at this point', 'info');
        return;
      }

      while (true) {
        const choice =
          skipPrompt && canNavigate && options.length === 1
            ? NAVIGATE
            : await selectAction(ctx, { layout, title: offerSummary ? 'Summarize branch?' : 'Select action', entryId, options });
        if (choice === undefined) break; // Esc reopens the tree from the snapshot.
        if (!options.includes(choice)) return;
        if (choice === JUMP) {
          if (jump.scrollTo(tui, readJumpTarget(ctx, entryId))) snapshot = { ...snapshot, selectedId: entryId };
          else ctx.ui.notify('Could not locate the message in the transcript', 'warning');
          break;
        }

        let customInstructions: string | undefined;
        if (choice === CUSTOM_SUMMARY) {
          customInstructions = await ctx.ui.editor('Custom summarization instructions');
          if (customInstructions === undefined) continue;
        }

        if (!ctx.isIdle()) {
          ctx.abort();
          await ctx.waitForIdle();
        }
        await ctx.navigateTree(entryId, { summarize: choice === SUMMARIZE || choice === CUSTOM_SUMMARY, customInstructions });
        return;
      }
    }
  } catch (error) {
    ctx.ui.notify(error instanceof Error ? error.message : String(error), 'error');
  }
}
