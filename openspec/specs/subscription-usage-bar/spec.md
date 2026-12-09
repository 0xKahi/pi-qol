# subscription-usage-bar Specification

## Purpose

Define the subscription usage progress bar shared by the custom footer and the model selector Usage section: its segmented and legacy styles, severity colors, and configuration.

## Requirements

### Requirement: Bar style selection
The configuration SHALL support `custom_footer.display.legacyUsageBar` as a boolean defaulting to `false`. When `false`, every subscription usage bar SHALL use the segmented style; when `true`, every subscription usage bar SHALL use the legacy style. The setting SHALL apply to the footer and the model selector Usage section alike.

#### Scenario: Setting omitted
- **WHEN** configuration omits `display.legacyUsageBar`
- **THEN** the footer and the model selector Usage section render segmented bars

#### Scenario: Legacy enabled
- **WHEN** `display.legacyUsageBar` is `true`
- **THEN** the footer and the model selector Usage section render legacy bars

#### Scenario: Invalid value
- **WHEN** `display.legacyUsageBar` is not a boolean
- **THEN** configuration validation fails

### Requirement: Segmented bar glyphs and width
A segmented bar SHALL use `▰` for filled segments and `▱` for empty segments. The footer SHALL render 8 segments; the model selector Usage section SHALL render 10 segments. The filled count SHALL be the used percentage, clamped to 0-100, times the segment count divided by 100, rounded to the nearest integer.

#### Scenario: Footer at 25%
- **WHEN** the footer shows a window 25% used with the segmented style
- **THEN** the bar is `▰▰▱▱▱▱▱▱`

#### Scenario: Over 100%
- **WHEN** a window reports 130% used
- **THEN** every segment is filled

### Requirement: Severity thresholds
A segmented bar's filled segments SHALL be colored by severity of the used percentage: low when at most 60, medium when greater than 60 and at most 80, high when greater than 80. Empty segments SHALL use the dim theme styling.

#### Scenario: Low usage
- **WHEN** a window is 60% used
- **THEN** filled segments use the low color

#### Scenario: Medium usage
- **WHEN** a window is 61% or 80% used
- **THEN** filled segments use the medium color

#### Scenario: High usage
- **WHEN** a window is 81% used
- **THEN** filled segments use the high color

#### Scenario: Empty segments
- **WHEN** a segmented bar has empty segments
- **THEN** they use the same dim styling as empty segments of the legacy bar

### Requirement: Severity color configuration
The configuration SHALL accept optional `custom_footer.colors.subUsageLow`, `subUsageMedium`, and `subUsageHigh`, each a `#RRGGBB` hex color. A configured color SHALL be applied as a truecolor foreground when color output is enabled. When a color is omitted, the theme `success`, `warning`, or `error` color respectively SHALL be used.

#### Scenario: Defaults from the theme
- **WHEN** no severity colors are configured and a window is 90% used
- **THEN** filled segments use the theme `error` color

#### Scenario: Configured color
- **WHEN** `colors.subUsageMedium` is `#FFAA00`, color output is enabled, and a window is 70% used
- **THEN** filled segments use `#FFAA00`

#### Scenario: Invalid color
- **WHEN** `colors.subUsageHigh` is not a `#RRGGBB` hex string
- **THEN** configuration validation fails

### Requirement: Legacy bar
A legacy bar SHALL be identical to the bar shown before this change: `█` filled and `░` empty segments, 10 segments, filled segments in the fixed provider usage color, and empty segments in dim styling. Severity colors SHALL NOT apply to a legacy bar.

#### Scenario: Legacy footer bar
- **WHEN** `display.legacyUsageBar` is `true` and the footer shows a Claude window 30% used
- **THEN** the bar is `███░░░░░░░` with the filled part in `#D97706`

#### Scenario: Severity colors ignored in legacy mode
- **WHEN** `display.legacyUsageBar` is `true`, `colors.subUsageHigh` is configured, and a window is 95% used
- **THEN** filled segments use the provider usage color, not `colors.subUsageHigh`

### Requirement: Surrounding usage text unchanged
Changing the bar style SHALL NOT change the window label, percentage, refresh icon, reset description, or pace text, nor their colors.

#### Scenario: Percentage color with segmented bar
- **WHEN** the footer shows a Claude window 90% used with the segmented style and color output enabled
- **THEN** the percentage text is colored `#D97706` while the filled segments use the high color
