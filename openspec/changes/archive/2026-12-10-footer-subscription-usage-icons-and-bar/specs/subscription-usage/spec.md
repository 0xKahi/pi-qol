# Spec Delta

## MODIFIED Requirements

### Requirement: Fixed provider usage colors
The system SHALL use one fixed usage color per supported provider (Claude `#D97706`, Codex `#10B981`, OpenCode Go `#00ADD8`) for the provider-colored parts of every subscription usage display: the provider label, window labels, percentages, and legacy-style bar fill. Segmented-style bar fill SHALL use the severity colors defined by the subscription usage bar instead. It SHALL NOT offer configuration options for the provider colors.

#### Scenario: Same color everywhere
- **WHEN** Claude usage is shown in the footer and in the model selector Usage section with color output enabled
- **THEN** both use `#D97706` for the provider-colored parts

#### Scenario: OpenCode Go color
- **WHEN** OpenCode Go usage is shown in the footer or the model selector Usage section with color output enabled
- **THEN** the provider-colored parts use `#00ADD8`

#### Scenario: Segmented bar fill is not provider-colored
- **WHEN** Claude usage is shown with the segmented bar style and color output enabled
- **THEN** the filled segments use the severity color while the percentage uses `#D97706`

#### Scenario: Former color keys are ignored
- **WHEN** a config file still sets `custom_footer.colors.anthropicUsage`
- **THEN** the config loads without a validation error and the fixed Claude color is used
