# better-session-tree Specification

## Purpose

Provide an optional, Vim-driven session tree browser that matches Pi's native tree selector for browsing and branching a session, and adds modal search, a floating filter picker, and a jump-to-message view of the active branch.

## Requirements

### Requirement: Better Session Tree configuration
The system SHALL expose `better_session_tree.enabled`, `better_session_tree.layout` and `better_session_tree.maxHeight`. `maxHeight` SHALL default to 0.4 and accept only numbers greater than zero and at most one. `enabled` SHALL default to `false`. `layout` SHALL accept `inline` or `overlay` and default to `inline`. While disabled, the feature SHALL perform no command, event-driven or UI activity.

#### Scenario: Section omitted
- **WHEN** pi-qol loads configuration without a `better_session_tree` section
- **THEN** Better Session Tree is disabled
- **AND THEN** its layout defaults to `inline`

#### Scenario: Feature enabled
- **WHEN** pi-qol loads configuration with `better_session_tree.enabled` set to `true`
- **THEN** the `/better-session-tree` command and the Vim event entry point are active

#### Scenario: Invalid layout
- **WHEN** `better_session_tree.layout` is neither `inline` nor `overlay`
- **THEN** configuration validation rejects the value

#### Scenario: Height override
- **WHEN** a trusted project overrides only maxHeight with 0.6
- **THEN** the tree uses 60% as its cap and retains inherited enabled and layout values

#### Scenario: Invalid fraction
- **WHEN** maxHeight is zero, negative, above one or a string
- **THEN** configuration validation rejects the value

### Requirement: Command activation
The system SHALL provide an argument-free `/better-session-tree` command that opens the Better Session Tree in TUI mode. It SHALL NOT replace or alter Pi's built-in `/tree` command.

#### Scenario: Command opens the tree
- **WHEN** an enabled user invokes `/better-session-tree` without arguments in TUI mode and the session has entries
- **THEN** the Better Session Tree opens with the current leaf selected

#### Scenario: Command receives arguments
- **WHEN** a user invokes `/better-session-tree` with any non-whitespace argument
- **THEN** the system reports that the command accepts no arguments and does not open the tree

#### Scenario: Not in TUI mode
- **WHEN** the command is invoked where custom TUI components are unavailable
- **THEN** the system reports that the command requires TUI mode and does not open the tree

#### Scenario: Empty session
- **WHEN** the command is invoked in a session with no entries
- **THEN** the system reports that there are no entries in the session and does not open the tree

#### Scenario: Feature disabled
- **WHEN** a user invokes `/better-session-tree` while the feature is disabled
- **THEN** the system reports that the feature is disabled and does not open the tree

### Requirement: Vim event activation
The system SHALL listen for `pi.vimKeys.event:pi-qol.better_session_tree` and, when enabled in an interactive session, SHALL open the Better Session Tree with the same behaviour, including branching, as `/better-session-tree`.

#### Scenario: Event opens the tree
- **WHEN** the event is emitted during an enabled interactive session
- **THEN** the Better Session Tree opens exactly as if `/better-session-tree` had been invoked

#### Scenario: Navigation from the event before any command use
- **WHEN** the event opens the tree in a session where `/better-session-tree` has not been invoked yet
- **AND WHEN** the user chooses a navigation option for an entry
- **THEN** the session navigates to that entry exactly as it would from the command

#### Scenario: Editor draft is preserved
- **WHEN** the editor contains unsent text and the event is emitted
- **THEN** the editor text is unchanged when the tree opens and after it closes without navigating
- **AND THEN** nothing is added to the transcript, the session or the model context

#### Scenario: Event without eligible context
- **WHEN** the event is emitted before a session is available or while the feature is disabled
- **THEN** the system performs no action

### Requirement: Modal presentation
The tree SHALL open titled `Better Session Tree` using the configured layout: inline in the normal custom-UI flow, or in a centered bordered overlay. The entire dialog including frame, search, status and hints SHALL fit within floor(terminal rows times maxHeight), with a minimum budget of one row. It SHALL shrink to fit short lists and recompute on resize. Paging SHALL use the visible entry capacity.

#### Scenario: Inline layout
- **WHEN** the tree opens with layout `inline`
- **THEN** it renders inline in the normal custom-UI flow

#### Scenario: Overlay layout
- **WHEN** the tree opens with layout `overlay`
- **THEN** it renders in a centered bordered overlay

#### Scenario: Small terminal
- **WHEN** the available space cannot accommodate five entries
- **THEN** the tree shows fewer entries, prioritizing the selected entry or empty state over decoration without exceeding the budget

#### Scenario: Long session and resize
- **WHEN** a long session opens at the default fraction on a 40-row terminal and resizes to 30 rows
- **THEN** the complete tree fits first within 16 rows and then within 12, keeping selection visible in either layout

#### Scenario: Short results
- **WHEN** filtering leaves one entry with room to spare
- **THEN** the tree does not pad to the maximum height

### Requirement: Native tree rendering
The tree SHALL render session entries as Pi's native tree selector does: indented branch connectors, a marker for entries on the active path, the active branch ordered first, entry labels, and the same per-type entry text (role prefixes, tool summaries, compaction, branch summary, label, title, model and custom entries). The selected row SHALL be visibly highlighted.

#### Scenario: Active path is marked
- **WHEN** the tree renders a session with several branches
- **THEN** entries on the root-to-leaf path of the current leaf carry the active-path marker
- **AND THEN** the active branch is listed before sibling branches

#### Scenario: Labelled entry
- **WHEN** an entry has a label
- **THEN** its row shows the label alongside the entry text

### Requirement: Folding
The user SHALL be able to fold and unfold a branch at the selected entry with `Ctrl+Left` and `Ctrl+Right` in Normal mode, as in the native selector. A folded branch SHALL hide its descendants and show a folded marker.

#### Scenario: Fold a branch
- **WHEN** the selected entry starts a foldable branch and the user presses `Ctrl+Left` in Normal mode
- **THEN** its descendants are hidden and the entry shows a folded marker

#### Scenario: Unfold a branch
- **WHEN** the selected entry is folded and the user presses `Ctrl+Right` in Normal mode
- **THEN** its descendants are shown again

#### Scenario: Insert mode keeps word motion
- **WHEN** the search input is in Insert mode and the user presses `Ctrl+Left` or `Ctrl+Right`
- **THEN** the caret moves by word in the query and folding does not change

### Requirement: Filter modes
The tree SHALL support the native filter modes `default`, `no-tools`, `user-only`, `labeled-only` and `all` with native semantics. The tree SHALL open with Pi's configured tree filter mode. Changing the filter SHALL clear folds and keep the search query.

#### Scenario: Default filter hides bookkeeping entries
- **WHEN** the filter is `default`
- **THEN** label, model-change, thinking-level-change, session-info, context-edit and custom entries are hidden

#### Scenario: User-only filter
- **WHEN** the filter is `user-only`
- **THEN** only user message entries are shown

#### Scenario: Filter change keeps the query
- **WHEN** the user changes the filter while a search query is set
- **THEN** the query is kept and applied to the new filter's entries
- **AND THEN** all folds are cleared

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

### Requirement: Mini Vim search input
The search line SHALL be a Mini Vim input that opens in Normal mode with an empty query and shows its mode. Insert mode SHALL edit the query; Normal mode SHALL accept Vim editing commands. `/` in Normal mode SHALL enter Insert mode.

#### Scenario: Opens in Normal mode
- **WHEN** the tree opens
- **THEN** the search input is in Normal mode with an empty query and shows a Normal mode indicator

#### Scenario: Type a query
- **WHEN** the user presses `i` or `/` in Normal mode and types text
- **THEN** the typed text becomes the query and the tree is filtered as the query changes

#### Scenario: Leave Insert mode
- **WHEN** the input is in Insert mode and the user presses Esc
- **THEN** the input returns to Normal mode, the query is kept and the tree stays open

### Requirement: Native search matching
The search SHALL match as the native selector does: the query is split on whitespace and an entry matches only if every token is a case-insensitive substring of its searchable text. Matches are not highlighted.

#### Scenario: All tokens must match
- **WHEN** the query is `fix bug`
- **THEN** only entries whose searchable text contains both `fix` and `bug`, in any order and case, are shown

#### Scenario: Empty query
- **WHEN** the query is empty or whitespace
- **THEN** every entry allowed by the active filter is shown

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

### Requirement: Dismissal
Esc in Normal mode with no pending Vim command SHALL close the tree without changing the session, whether or not a query is set.

#### Scenario: Close from Normal mode
- **WHEN** the input is in Normal mode with a query set and the user presses Esc
- **THEN** the tree closes and the session leaf is unchanged

#### Scenario: Esc cancels a pending command
- **WHEN** the input is in Normal mode with a pending Vim command and the user presses Esc
- **THEN** the pending command is cancelled and the tree stays open

### Requirement: Entry actions
In Normal mode, `Shift+L` SHALL edit the selected entry's label and `Shift+T` SHALL toggle label timestamps, as in the native selector. Standalone Normal-mode `y` with no pending command SHALL copy the selected entry’s text to the clipboard. `Ctrl+X` SHALL NOT trigger entry copy in any mode.

#### Scenario: Edit a label
- **WHEN** the user presses `Shift+L` in Normal mode, enters a label and confirms
- **THEN** the selected entry's label is saved to the session and shown in its row

#### Scenario: Clear a label
- **WHEN** the user edits a label and confirms an empty value
- **THEN** the entry's label is removed

#### Scenario: Copy an entry
- **WHEN** the user presses `y` in idle Normal mode
- **THEN** the selected entry's text is copied to the clipboard and the tree stays open

#### Scenario: Shift letters type in Insert mode
- **WHEN** the input is in Insert mode and the user presses `Shift+L`
- **THEN** `L` is added to the query and no label editor opens

#### Scenario: Query takes precedence
- **WHEN** the user types y in Insert mode, uses fy in Normal mode or yanks a Visual selection
- **THEN** the query receives the corresponding typing, motion or yank and the entry is not copied

#### Scenario: Former shortcut
- **WHEN** the user presses Ctrl+X in Normal or Insert mode
- **THEN** no entry is copied

### Requirement: Entry action menu
Enter SHALL close the tree and show a menu for the selected entry, using the configured layout. Above the options, the menu SHALL show the selected entry rendered as its tree row (same role colours, labels and truncated text). The menu SHALL offer native navigation options for any entry other than the current leaf, and Jump to message when eligible. `j`/`k` and arrows SHALL move the cursor, `gg` and `G` SHALL move it to the first and last option, Enter SHALL choose, and Esc SHALL reopen the tree with the same selection, filter and query.

#### Scenario: Menu shows the selected entry
- **WHEN** the menu opens for an entry
- **THEN** the entry is shown above the options exactly as its tree row text, colours and truncation

#### Scenario: Jump to first and last option
- **WHEN** the menu is open and the user presses `G`, then `gg`
- **THEN** the cursor moves to the last option, then to the first option

#### Scenario: Menu for another entry
- **WHEN** the user presses Enter on an entry that is not the current leaf
- **THEN** the menu offers `No summary`, `Summarize` and `Summarize with custom prompt`
- **AND THEN** it also offers `Jump to message` when that entry is eligible

#### Scenario: Current leaf with jump available
- **WHEN** the user presses Enter on the current leaf and it is eligible for Jump to message
- **THEN** the menu offers only `Jump to message`

#### Scenario: Current leaf without jump
- **WHEN** the user presses Enter on the current leaf and it is not eligible for Jump to message
- **THEN** no menu is shown and the system reports that the session is already at this point

#### Scenario: Cancel the menu
- **WHEN** the user presses Esc on the menu
- **THEN** the tree reopens with the same entry selected, the same filter and the same query

### Requirement: Branch summary preference
When Pi's branch-summary skip-prompt setting is on, the navigation options SHALL collapse to one option that navigates without a summary. If that is the only option, the system SHALL navigate immediately without showing a menu.

#### Scenario: Skip prompt without jump
- **WHEN** the skip-prompt setting is on and the user presses Enter on a non-leaf entry not eligible for Jump to message
- **THEN** the session navigates to that entry without a summary and without showing a menu

#### Scenario: Skip prompt with jump
- **WHEN** the skip-prompt setting is on and the selected non-leaf entry is eligible for Jump to message
- **THEN** the menu offers `Navigate here` and `Jump to message`

### Requirement: Tree navigation
Choosing a navigation option SHALL navigate the session to the entry as Pi's native tree does: stop an active response first, optionally summarize the abandoned branch, set the leaf and refresh the transcript. Selecting a user message SHALL put its text in an empty editor.

#### Scenario: Navigate without a summary
- **WHEN** the user chooses `No summary` for an assistant entry
- **THEN** that entry becomes the session leaf and the transcript shows the new active path

#### Scenario: Navigate with a custom summary prompt
- **WHEN** the user chooses `Summarize with custom prompt` and submits instructions
- **THEN** the abandoned branch is summarized using those instructions before navigating

#### Scenario: Cancel custom instructions
- **WHEN** the user cancels the custom instructions editor
- **THEN** the action menu is shown again for the same entry

#### Scenario: Select a user message
- **WHEN** the user navigates to a user message while the editor is empty
- **THEN** the leaf moves to that message's parent and the editor contains the message text

#### Scenario: Navigate while streaming
- **WHEN** the user commits to a navigation option while the agent is responding
- **THEN** the response is stopped before the session navigates

### Requirement: Jump to message eligibility
Jump to message SHALL be offered only in fullscreen TUI mode, and only for an entry on the active path whose transcript component can be located unambiguously. User, assistant, custom, compaction and branch-summary messages, tool results (located by tool call id) and bash executions are eligible. Entries on other branches, hidden by compaction, or with no own transcript component are never eligible. When a component cannot be matched unambiguously (for example a live user message whose text repeats), the entry is not eligible.

#### Scenario: Regular TUI mode
- **WHEN** Pi runs in regular (non-fullscreen) TUI mode
- **THEN** the menu never offers Jump to message

#### Scenario: Entry on another branch
- **WHEN** the selected entry is not on the active path
- **THEN** the menu does not offer Jump to message

#### Scenario: Message on the active path in fullscreen
- **WHEN** Pi runs in fullscreen mode and the selected entry is a message shown in the transcript that was rendered from the session
- **THEN** the menu offers Jump to message

#### Scenario: Tool output
- **WHEN** Pi runs in fullscreen mode and the selected entry is a tool result on the active path shown in the transcript
- **THEN** the menu offers Jump to message, which scrolls to that tool's output

#### Scenario: Ambiguous live message
- **WHEN** the selected entry's transcript component cannot be matched unambiguously
- **THEN** the menu does not offer Jump to message and the other options keep working

#### Scenario: Transcript cannot be located
- **WHEN** the transcript or the entry's message cannot be located in the running TUI
- **THEN** the menu does not offer Jump to message and the other options keep working

### Requirement: Jump to message
Choosing Jump to message SHALL scroll the fullscreen transcript so the entry's message starts at the top of the viewport, or as close as scrolling allows. It SHALL NOT change the session leaf, the editor or the transcript content.

#### Scenario: Jump to an earlier message
- **WHEN** the user chooses Jump to message for an earlier message on the active path
- **THEN** the menu closes and the transcript scrolls so that message starts at the top of the viewport
- **AND THEN** the tree reopens with that entry selected and the same filter and query
- **AND THEN** the session leaf and editor content are unchanged

#### Scenario: Jump near the end
- **WHEN** the target message is too close to the end of the transcript to reach the top of the viewport
- **THEN** the transcript scrolls as far as it can with the message visible

#### Scenario: Message disappears before the jump
- **WHEN** the target message can no longer be located when Jump to message runs
- **THEN** the system reports that the message could not be located and the transcript does not scroll

### Requirement: Mode-aware key hints
The tree SHALL show a help footer whose hints reflect the current input mode, including `y` for copy only in Normal mode, other Normal-only keys while in Normal mode and the Insert-mode navigation chords while in Insert mode.

#### Scenario: Normal-mode hints
- **WHEN** the input is in Normal mode
- **THEN** the footer shows hints for `j/k`, `gg/G`, entering Insert mode, `␣j` jump, `␣of` filters and Esc to close
- **AND THEN** it does not show `Ctrl+F` or `Ctrl+X`

#### Scenario: Insert-mode hints
- **WHEN** the input is in Insert mode
- **THEN** the footer shows hints for `Ctrl+J/Ctrl+K` navigation and Esc to return to Normal mode
- **AND THEN** it does not show filter, jump or entry copy hints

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

### Requirement: Fullscreen search gestures
In fullscreen mode the tree SHALL support cursor placement and text selection in the search field when Mini Vim mouse support is enabled. Disabling it SHALL preserve host screen selection for that field.

#### Scenario: Click and select
- **WHEN** the user clicks, double-clicks or triple-clicks search text in either layout
- **THEN** the cursor moves, the word is selected or the entire query is selected, respectively

#### Scenario: Drag outside
- **WHEN** a drag starts in search and ends over the list
- **THEN** search retains the gesture through release without selecting or confirming a tree entry

#### Scenario: Search gestures disabled
- **WHEN** Mini Vim mouse support is disabled and the user drags across search text
- **THEN** the host can select screen text and copy on release

### Requirement: Fullscreen tree gestures
In fullscreen mode in both layouts the tree SHALL support primary clicks and wheel browsing on visible entry rows. Browsing SHALL preserve query and filter and SHALL NOT navigate the session without confirmation.

#### Scenario: Select a row
- **WHEN** the user single-clicks a visible entry in a scrolled or filtered list
- **THEN** that entry becomes selected without invoking Enter

#### Scenario: Confirm an entry
- **WHEN** the user double-clicks an entry
- **THEN** the original clicked entry follows the Enter flow exactly once, including any applicable skip-prompt behavior

#### Scenario: Wheel browsing
- **WHEN** the user scrolls over entries
- **THEN** selection moves by the signed logical line count, stopping at the first or last visible result without scrolling the transcript

#### Scenario: Non-entry targets
- **WHEN** the user clicks the frame, status, hints or empty state, or interacts with the filter picker or label editor
- **THEN** the underlying tree does not select or confirm an entry
