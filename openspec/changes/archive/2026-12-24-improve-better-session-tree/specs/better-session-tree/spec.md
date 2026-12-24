# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
