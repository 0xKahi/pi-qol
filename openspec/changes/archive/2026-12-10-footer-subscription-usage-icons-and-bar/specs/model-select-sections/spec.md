# Spec Delta

## ADDED Requirements

### Requirement: Usage bar style
Each Usage section window row SHALL render its progress bar with the shared subscription usage bar at 10 segments, following the style and severity colors configured for the custom footer.

#### Scenario: Segmented bar in the Usage section
- **WHEN** `custom_footer.display.legacyUsageBar` is `false` and a `Week` window is 81% used
- **THEN** its row shows a 10-segment `▰`/`▱` bar whose filled segments use the high severity color

#### Scenario: Legacy bar in the Usage section
- **WHEN** `custom_footer.display.legacyUsageBar` is `true` and color output is enabled
- **THEN** each row shows the `█`/`░` bar with the filled part in the provider usage color, as before this change

## MODIFIED Requirements

### Requirement: Usage window display
For a provider with usage data, the active provider tab SHALL list every rate window in provider order, with one blank line between consecutive window rows. Each row SHALL show the window label, a progress bar, the used percentage, the time until reset when known, and a pace indicator when the pace is known. A header line SHALL show the provider name and how long ago the displayed data was fetched. The provider name, window labels, and used percentages SHALL use the fixed provider usage color that the custom footer also uses. The reset text SHALL be dim. While the Usage section is visible, the freshness line and reset countdowns SHALL update at least once per second without user input.

#### Scenario: Windows are listed
- **WHEN** Claude usage has a `5h` window 48% used resetting in 2h13m and a `Week` window 81% used resetting in 3d4h
- **THEN** the Claude tab shows two rows with their labels, progress bars, `48%` and `81%`, `2h13m` and `3d4h`, and pace indicators

#### Scenario: Ahead-of-pace window is distinguished
- **WHEN** a window's pace is `ahead` or `limit`
- **THEN** its pace indicator is shown in warning or error styling respectively

#### Scenario: Freshness line
- **WHEN** the displayed data was fetched 42 seconds ago
- **THEN** the header line indicates it was updated 42s ago

#### Scenario: Provider colors match the footer
- **WHEN** color output is enabled
- **THEN** the Claude provider name, window labels, and percentages are colored `#D97706`, as in the footer

#### Scenario: Times tick while visible
- **WHEN** the Usage section is visible and 1 second passes without input
- **THEN** the modal re-renders so the freshness line and reset times update

#### Scenario: No ticking elsewhere
- **WHEN** the Select Model section is active or the modal is closed
- **THEN** no timed re-render is requested for the Usage section

#### Scenario: Rows are spaced
- **WHEN** a provider tab shows two or more windows
- **THEN** exactly one blank line separates each pair of consecutive window rows
