# Spec Delta

## MODIFIED Requirements

### Requirement: Usage section navigation
The Usage section SHALL use Vim-style navigation (`j`/`k` and arrow keys to move between rows, `gg`/`G` for first and last row, `Esc`/`q` to close). It SHALL have no text filter. Its help footer SHALL include the refresh key hint. Select Model SHALL instead use a mode-aware filter.

#### Scenario: q closes from Usage
- **WHEN** the user presses `q` while Usage is active with no open layer
- **THEN** the modal closes without changing the model

#### Scenario: q types in Select Model
- **WHEN** the user presses `q` in Insert mode in Select Model
- **THEN** `q` is added to the filter query

#### Scenario: Refresh hint shown
- **WHEN** the Usage section is active
- **THEN** the help footer includes a hint that `r` refreshes

## ADDED Requirements

### Requirement: Mode-aware model selection
Select Model SHALL open its single-line Mini Vim filter in Normal mode and enable the Mini Vim mode prefix without adding pi-qol configuration. Unconsumed Normal-mode `j` and `k` SHALL move the result highlight down and up respectively without changing the query. In Insert mode, distinguishable `Ctrl+J` and `Ctrl+K` events SHALL move the result highlight down and up respectively without changing the query or leaving Insert. Enter SHALL confirm the highlighted result in either mode.

#### Scenario: Navigate without modifiers
- **WHEN** the user opens a picker with multiple results, presses `j`, then `k`
- **THEN** the highlight moves down one row and back up, and the query is unchanged

#### Scenario: Edit the shared query
- **WHEN** the user presses `i` from Normal mode and types `jk`
- **THEN** both letters are inserted into the query used across model tabs rather than interpreted as row navigation

#### Scenario: Show the current filter mode
- **WHEN** the picker opens with enough width for the prefix and caret, and the user presses `i`
- **THEN** the filter displays `N` in Normal and `I` after entering Insert
- **AND** neither prefix is part of the query

#### Scenario: Navigate while editing
- **WHEN** the user presses `Ctrl+J`, then `Ctrl+K` in Insert with multiple results and the terminal reports these separately from Enter
- **THEN** the highlight moves down one row and back up
- **AND** the filter remains in Insert with the query unchanged

#### Scenario: Leave editing before dismissing
- **WHEN** the user presses Esc in Insert mode with default bindings and no open layer
- **THEN** the picker stays open in Normal mode with the query intact
- **AND** a subsequent unconsumed Esc dismisses without selecting a model

#### Scenario: Submit a filtered selection
- **WHEN** the user presses Enter with a model highlighted in Normal or Insert mode
- **THEN** the picker confirms that model exactly once
