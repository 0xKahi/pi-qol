# Spec Delta

## MODIFIED Requirements

### Requirement: Optional shared filter input
The dialog SHALL support an optional text filter between the tab strip and tab content, notify tabs of edits and retain one query across tabs. A plain filter SHALL receive printable keys not claimed by navigation. A mode-aware filter SHALL have the opportunity to consume keys before ordinary navigation, but SHALL NOT intercept reserved tab or section shortcuts, captured input or input directed to an open layer.

#### Scenario: Typing filters the active view
- **WHEN** the dialog has a filter and the user types printable characters while editing
- **THEN** the query updates and filter-aware tabs re-filter their items

#### Scenario: Query persists across tab switches
- **WHEN** the user types a query, switches tab, and returns
- **THEN** the same query remains in effect

#### Scenario: Editing action takes precedence over dismissal
- **WHEN** a mode-aware filter consumes a key also bound to dismiss
- **THEN** the dialog stays open and does not also dispatch the dismissal

#### Scenario: Unconsumed navigation reaches the list
- **WHEN** the mode-aware filter declines a navigation key and the list is active
- **THEN** the dialog dispatches the corresponding list action once
