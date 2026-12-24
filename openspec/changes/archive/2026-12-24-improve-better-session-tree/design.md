# Design

## Context

TreeTab currently computes a half-terminal window with a five-row minimum independently of ModalDialog. Its status line is part of tab output. The shell's half-height mode pads content and its mouse handler forwards directly to the active tab or layer, bypassing the filter. See proposal.md for the intended changes.

## Goals / Non-Goals

**Goals:** Use one rendered layout for sizing, paging and pointer targeting. Keep the modal library independent of Mini Vim and reuse existing selection and clipboard paths.

**Non-Goals:** No new terminal mouse protocol, global mouse setting, changes to other features, or mouse controls for the separate action menu, filter picker or label editor.

## Decisions

1. **Budget the whole frame.** Validate the fraction in both Zod schemas, defaulting only in the full schema. Pass it alongside layout through command, selection loop and every tree reopen. Add an opt-in compact maximum to the shell rather than changing half-height or approximating overhead in TreeTab. Compute max(1, floor(rows * fraction)) each render. Reserve actual frame and control lines, pass remaining capacity without padding, and let the tab reserve status before computing page size. On tiny budgets omit optional lines and framing as needed to preserve at least the selection or empty state (or active editor). Apply before either framing path; clipping a finished frame could hide selection.
2. **Route by rendered geometry.** Record final visible filter and content rectangles, excluding borders and prefixes. For opted-in dialogs translate local coordinates and bounds, preserve screen coordinates, and return the target result unchanged. Retain capture through release outside the rectangle; clear stale targets on layer changes and disposal. Respect overlay focus and active layers. Forward search events through the structural filter contract to Mini Vim 2.1.3 rather than importing it into the shell or reproducing its gesture logic. Leave unhandled events to Pi.
3. **Target stable rows.** Map local cells to the last rendered slice, excluding status and empty rows. On primary click select by entry ID and retain the window start while the selected row remains visible, rather than recentering under the pointer. Require a matching original entry for clickCount 2; reject stale hits after projection changes. Use the existing confirmation callback once, not a synthetic key or separate navigation path. Consume wheel events over rows even at boundaries; clamp by wheelDelta and request redraw. Preserve keyboard access and recenter as needed for keyboard navigation.
4. **Reserve only bare y.** Replace the unconditional Ctrl+X handler with the same Normal/no-pending guard used for G. Delegate all other y input to Mini Vim, including Visual selection. Do not retain an alias that conflicts with the requested replacement.

## Risks / Trade-offs

- Tiny fractions can hide hints or search → document the trade-off and test minimum budgets and resize recovery.
- Shared shell regressions → opt in only from the tree and exercise legacy height and mouse paths.
- Double-click can navigate immediately under Pi's skip preference → document Enter parity and test that a single click never commits.

## Migration Plan

Existing configs inherit 0.4. Document the shortcut replacement and fraction alongside the regenerated schema. No session data changes. Roll back by reverting the release and removing any explicit maxHeight override.
