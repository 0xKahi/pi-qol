# Design

## Context

See proposal.md for the failure. AnimatedIconRenderer.prefix currently treats a generated sequence as uploaded. KittyImageSlot caches that sequence, but neither object knows whether Pi used the line. Pi TUI 1.10.0 updates its fullscreen screen snapshot after terminal.write. The footer already checks getScreenLines() for resets. The snapshot represents composed output, not a terminal acknowledgement.

## Goals / Non-Goals

- Keep measurement safe for any number of passes and keep animation data out of ordinary repaints after confirmation.
- Do not intercept terminal writes, change graphics detection, add polling, or alter lazy loading, provider logos or timer scheduling.

## Decisions

### Confirm from the previous fullscreen output

Pass the previous screen lines from footer-component.ts to the renderer instead of reducing them to a reset boolean. Take one snapshot per native fullscreen call. Track three states for the current selection and layout:

- **Unsent:** return the complete upload inline and remember it as pending.
- **Pending:** look for the complete pending sequence within a previous screen line, before computing new playback commands. If absent, return a complete upload with current playback and retain that candidate. If present, transition to confirmed.
- **Confirmed:** emit placement and current playback only. Keep confirmation across placement-only snapshots. Do not scan payloads again until invalidated.

An empty snapshot ([]) means startup or reset. Invalidate prior evidence and immediately record the new full upload as pending, so the next committed snapshot can confirm it. Repeated empty passes keep the same slot. An unavailable snapshot (undefined) cannot confirm anything: discard evidence and return a complete inline upload without recording a candidate. Neither retry counts nor a microtask establish that Pi selected the line. Direct writes would bypass synchronized drawing.

### Distinguish successive uploads

Invalidate on selection reset, hide, clear, disposal, explicit invalidation, width or row changes, screen reset and leaving native fullscreen. Discard both pending evidence and confirmation. Keep this state separate from the frame loader and the slot's encoded-sequence cache. In particular, invalidate before timer-based placement: it clears the slot’s native upload flag, so a later return to native mode must upload before calling placeAnimation.

Check every new full upload candidate against the previous screen, including a changed playback sequence after a pending match fails. For example, after invalidating an idle upload, Pi can discard a working render and return to idle before committing anything. The old idle bytes must not confirm the replacement or let Pi skip the row as unchanged.

If the candidate already appears in the snapshot, retain the old slot's deletion and create a new KittyImageSlot. Rebuild the upload with its fresh ID so neither the static nor animated sequence cache can return the old ID. Keep the same slot for unchanged retries. A match for the original pending sequence takes precedence over generating a new candidate.

### Keep deletion commands through discarded renders

Track all retiring IDs in the renderer (a set of distinct inline deletion sequences from the old slots suffices). Prepend their deletions to each replacement until the snapshot confirms the combined output. Never overwrite earlier cleanup on another rotation. Keep cleanup independent of upload invalidation.

On hide, retain the active slot's deletion too. Replay pending deletions through discarded fullscreen passes until a snapshot contains the cleanup, or carry them into the next visible output. Never delete an ID after reusing it for a new placement. Keep the shared slot's one-shot clearInline behavior unchanged. On clear or disposal, release the active and all outstanding retired images through the teardown writer, then drop the records. Do not write directly during render.

## Risks / Trade-offs

- Pi may transform image lines before writing them → verify actual captured fullscreen terminal output as well as simulated snapshots. The current slot uses raw encodeKitty, not Pi's registered static-image cache.
- Missing evidence can cost an extra transmission → reuse the slot's cached encoding, never request an extra repaint for confirmation, and test sustained placement-only output after confirmation.
- Replacement can leave stale images → test inline deletion across discarded replacements and disposal while pending.

## Migration Plan

No persistent state or configuration changes. Deploy with the footer package; reverting the renderer and snapshot wiring restores the previous behavior.
