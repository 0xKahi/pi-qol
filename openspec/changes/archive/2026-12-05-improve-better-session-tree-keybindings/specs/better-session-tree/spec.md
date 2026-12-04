# Spec Delta

## ADDED Requirements

### Requirement: First and last entry motions
In Normal mode, `gg` SHALL move the selection to the first visible entry and `G` SHALL move it to the last visible entry. Neither SHALL change the query or its caret. `G` SHALL apply only when no Vim command is pending; a pending command (such as `f`, `r` or a leader chord) SHALL receive `G` as its argument. In Insert mode `g` and `G` SHALL type into the query.

#### Scenario: Jump to the last entry
- **WHEN** the input is in Normal mode with no pending command and the user presses `G`
- **THEN** the last visible entry is selected
- **AND THEN** the query and its caret are unchanged

#### Scenario: Jump to the first entry
- **WHEN** the input is in Normal mode and the user presses `g` then `g`
- **THEN** the first visible entry is selected
- **AND THEN** the query and its caret are unchanged

#### Scenario: G completes a pending command
- **WHEN** the input is in Normal mode, the user presses `f` and then `G`
- **THEN** the input runs `fG` on the query and the selection is unchanged

#### Scenario: Insert mode types g and G
- **WHEN** the input is in Insert mode and the user presses `G`
- **THEN** `G` is added to the query and the selection is re-evaluated against the new query

### Requirement: In-place Jump to message
In Normal mode, `<leader>j` (leader is Space) SHALL scroll the fullscreen transcript to the selected entry as Jump to message does, without closing the tree. The tree SHALL keep its selection, filter, query and input mode, in both `inline` and `overlay` layouts. When the selected entry is not eligible for Jump to message, the tree SHALL show a notice and SHALL NOT scroll.

#### Scenario: Jump without leaving the tree
- **WHEN** Pi runs in fullscreen mode, the selected entry is eligible for Jump to message and the user presses Space then `j` in Normal mode
- **THEN** the transcript scrolls so that entry's message starts at the top of the viewport, or as close as scrolling allows
- **AND THEN** the tree stays open with the same selection, filter, query and input mode
- **AND THEN** the session leaf and editor content are unchanged

#### Scenario: Repeated jumps while browsing
- **WHEN** the user selects another eligible entry and presses Space then `j` again
- **THEN** the transcript scrolls to the newly selected entry and the tree stays open

#### Scenario: Overlay layout
- **WHEN** the tree uses the `overlay` layout and the user triggers the in-place jump for an eligible entry
- **THEN** the transcript behind the overlay scrolls to that entry and the tree stays open
- **AND THEN** the transcript keeps that position after the tree closes

#### Scenario: Entry not eligible
- **WHEN** the selected entry is not eligible for Jump to message, or Pi is not in fullscreen mode, and the user presses Space then `j` in Normal mode
- **THEN** the tree shows a notice that the message cannot be jumped to
- **AND THEN** the transcript does not scroll and the tree stays open

#### Scenario: Scroll position survives closing
- **WHEN** the user triggers the in-place jump and then closes the tree with Esc
- **THEN** the transcript keeps the jumped-to scroll position

#### Scenario: Insert mode types a space
- **WHEN** the input is in Insert mode and the user presses Space then `j`
- **THEN** ` j` is added to the query and the transcript does not scroll

### Requirement: Quit with q
In Normal mode with no pending Vim command, `q` SHALL close the tree without navigating, like Esc. A pending command (such as `f` or `r`) SHALL receive `q` as its argument. In Insert mode `q` SHALL type into the query.

#### Scenario: Quit in Normal mode
- **WHEN** the input is in Normal mode with no pending command and the user presses `q`
- **THEN** the tree closes without navigating

#### Scenario: q completes a pending command
- **WHEN** the input is in Normal mode, the user presses `f` and then `q`
- **THEN** the input runs `fq` on the query and the tree stays open

#### Scenario: Insert mode types q
- **WHEN** the input is in Insert mode and the user presses `q`
- **THEN** `q` is added to the query and the tree stays open

### Requirement: Leader chord fallback
In Normal mode, Space SHALL start a leader chord and SHALL NOT move the query caret. Esc while a chord is pending SHALL cancel it and keep the tree open. A key that completes no binding SHALL cancel the chord and SHALL be consumed by it, following Mini Vim's pending-key behaviour.

#### Scenario: Cancel a pending chord
- **WHEN** the user presses Space in Normal mode and then Esc
- **THEN** the chord is cancelled and the tree stays open

#### Scenario: Unbound key after Space
- **WHEN** the user presses Space in Normal mode and then a key with no leader binding, such as `k`
- **THEN** the chord is cancelled and the key is consumed, so the selection does not move
- **AND THEN** the next `k` moves the selection up as usual

## MODIFIED Requirements

### Requirement: Floating filter picker
`<leader>of` (Space, `o`, `f`) in Normal mode SHALL open a floating filter picker above the tree, without closing the tree. It SHALL list every filter mode and mark the active one. Its rows SHALL be styled like the model-select picker: an accent `→` cursor and accent text on the highlighted row, and a success-coloured `✓` after the active mode. Picking a mode SHALL apply it and close the picker. `Ctrl+F`, the native filter shortcuts and filter cycling SHALL NOT be bound.

#### Scenario: Open the picker
- **WHEN** the user presses Space, `o` then `f` in Normal mode
- **THEN** a floating picker appears above the tree, which stays visible behind it
- **AND THEN** the active filter mode carries the `✓` mark and the `→` cursor starts on it

#### Scenario: Insert mode does not open the picker
- **WHEN** the input is in Insert mode and the user types a space, `o` and `f`
- **THEN** ` of` is added to the query and no picker opens

#### Scenario: Pick a filter
- **WHEN** the picker is open and the user moves the highlight with `j`/`k`, arrow keys or `Ctrl+J`/`Ctrl+K` and presses Enter
- **THEN** the highlighted filter mode is applied to the tree and the picker closes

#### Scenario: Dismiss the picker
- **WHEN** the picker is open and the user presses Esc
- **THEN** the picker closes, the filter is unchanged and the tree remains open

#### Scenario: Ctrl+F is unbound
- **WHEN** the user presses `Ctrl+F` in Normal or Insert mode, or while the picker is open
- **THEN** no picker opens or closes and the filter mode does not change

#### Scenario: Native filter shortcuts are unbound
- **WHEN** the user presses a native filter shortcut such as `Ctrl+T`, `Ctrl+U` or `Ctrl+O` in Normal mode
- **THEN** the filter mode does not change

### Requirement: Selection navigation keys
In Normal mode `j`/`k` SHALL move the selection down/up. In both modes, arrow keys and `Ctrl+J`/`Ctrl+K` SHALL move it down/up, and `Ctrl+D`/`Ctrl+U` SHALL page down/up. `PageDown`/`PageUp` SHALL page down/up whenever they reach the tree; in fullscreen mode with the `inline` layout Pi's transcript viewport handles them first and scrolls the transcript instead. In Insert mode these chords SHALL NOT edit the query.

#### Scenario: Normal-mode step
- **WHEN** the input is in Normal mode and the user presses `j`
- **THEN** the selection moves to the next visible entry and the query is unchanged

#### Scenario: Insert-mode step
- **WHEN** the input is in Insert mode and the user presses `Ctrl+J`
- **THEN** the selection moves to the next visible entry
- **AND THEN** the query and the input mode are unchanged

#### Scenario: Insert-mode letters type
- **WHEN** the input is in Insert mode and the user presses `j`
- **THEN** `j` is added to the query and the selection is re-evaluated against the new query

#### Scenario: Page in Insert mode
- **WHEN** the input is in Insert mode and the user presses `Ctrl+D`
- **THEN** the selection moves down one page and no character is deleted from the query

#### Scenario: PageDown in inline fullscreen
- **WHEN** Pi runs in fullscreen mode, the tree uses the `inline` layout and the user presses `PageDown`
- **THEN** the transcript scrolls down and the tree selection is unchanged

### Requirement: Mode-aware key hints
The tree SHALL show a help footer whose hints reflect the current input mode, including Normal-only keys while in Normal mode and the Insert-mode navigation chords while in Insert mode.

#### Scenario: Normal-mode hints
- **WHEN** the input is in Normal mode
- **THEN** the footer shows hints for `j/k`, `gg/G`, entering Insert mode, `␣j` jump, `␣of` filters and Esc to close
- **AND THEN** it does not show `Ctrl+F`

#### Scenario: Insert-mode hints
- **WHEN** the input is in Insert mode
- **THEN** the footer shows hints for `Ctrl+J/Ctrl+K` navigation and Esc to return to Normal mode
- **AND THEN** it does not show filter or jump hints
