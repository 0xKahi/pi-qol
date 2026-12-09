# Custom Footer Terminal Styling

## Purpose

Define how the custom footer applies configured terminal truecolor styling while preserving readable fallback text.

## Requirements

### Requirement: Configured truecolor styling
The custom footer SHALL apply each configured custom-footer hex color to its corresponding text using terminal truecolor when color output is enabled. The subscription usage segment's text provider label, window label, and percentage SHALL use the fixed per-provider usage color (Claude `#D97706`, Codex `#10B981`, OpenCode Go `#00ADD8`). Its filled bar segments SHALL follow the subscription usage bar style: severity colors for the segmented style, the provider usage color for the legacy style.

#### Scenario: Directory color is configured
- **WHEN** the custom footer renders a directory with a configured directory color and color output is enabled
- **THEN** the directory segment uses that configured foreground truecolor
- **AND** stripping ANSI sequences yields the unchanged directory text

#### Scenario: Model name color is configured
- **WHEN** the custom footer renders a model name with a configured model color and color output is enabled
- **THEN** the model name uses that configured foreground truecolor
- **AND** its visible text remains unchanged

#### Scenario: Subscription usage color is configured
- **WHEN** the custom footer renders supported-provider subscription usage with the legacy bar style and color output is enabled
- **THEN** the response label, window label, filled progress, and percentage use that provider's fixed usage color

#### Scenario: Subscription usage with segmented bar
- **WHEN** the custom footer renders supported-provider subscription usage with the segmented bar style and color output is enabled
- **THEN** the text provider label, window label, and percentage use that provider's fixed usage color
- **AND** the filled progress uses the severity color for the used percentage

### Requirement: Styling fallback behavior
The custom footer SHALL preserve readable plain text and existing Pi theme fallbacks when custom ANSI color output is unavailable or not configured.

#### Scenario: Optional custom color is absent
- **WHEN** the directory or model custom color is not configured
- **THEN** the footer renders that segment with the existing dim theme styling

#### Scenario: Terminal color output is disabled
- **WHEN** terminal color output is disabled by the styling library's environment or explicit setting
- **THEN** custom-colored segments render as unchanged primitive plain strings
- **AND** footer content, width calculation, and truncation remain functional

### Requirement: ANSI-compatible visible text
The custom footer SHALL produce text whose visible content can be recovered by general ANSI CSI stripping, together with removal of terminal image sequences, without altering non-ANSI characters.

#### Scenario: Styled subscription segment is stripped
- **WHEN** ANSI sequences are stripped from a styled subscription usage segment that shows the text provider label
- **THEN** the result contains the same provider labels, progress characters, percentage, and reset description as the unstyled segment

#### Scenario: Segment with provider icon is stripped
- **WHEN** ANSI and image sequences are stripped from a subscription usage segment that shows a provider icon
- **THEN** the result contains the icon's two placeholder columns, the window label, progress characters, percentage, and reset description

### Requirement: Git branch pill styling
When the current directory has a git branch and color output is enabled, the custom footer SHALL render the branch on the directory line as a pill: left cap `U+E0B6`, branch icon `U+F418`, a space, the branch name, right cap `U+E0B4`. The icon and name SHALL use the theme `text` foreground on the branch background color; both caps SHALL use the branch background color as foreground with no background.

#### Scenario: Branch pill with default background
- **WHEN** the footer renders a branch `feat/x` with color output enabled and no `colors.gitBranchBg` configured
- **THEN** the branch segment uses `#444a73` as the pill background and as the cap foreground
- **AND** stripping ANSI sequences yields `U+E0B6`, `U+F418`, ` feat/x`, `U+E0B4` in that order

#### Scenario: Branch pill with configured background
- **WHEN** `colors.gitBranchBg` is configured to a valid `#RRGGBB` color and a branch is rendered with color output enabled
- **THEN** the pill background and cap foreground use the configured color instead of `#444a73`

#### Scenario: Pill independent of directory color
- **WHEN** a branch is rendered with color output enabled and `colors.directory` is not configured
- **THEN** the branch is still rendered as the pill

#### Scenario: Spacing around the pill
- **WHEN** the footer renders a directory, a branch, and a session name with color output enabled
- **THEN** the visible text is the directory text, one space, the pill, then ` • ` followed by the session name

#### Scenario: No branch
- **WHEN** the footer renders and there is no git branch
- **THEN** no pill, caps, or branch icon are rendered

### Requirement: Git branch background color configuration
The custom footer configuration SHALL accept an optional `colors.gitBranchBg` value that must be a `#RRGGBB` hex color, defaulting to `#444a73` when omitted.

#### Scenario: Color omitted
- **WHEN** the configuration omits `colors.gitBranchBg`
- **THEN** the resolved configuration uses `#444a73`

#### Scenario: Invalid color
- **WHEN** `colors.gitBranchBg` is not a `#RRGGBB` hex string
- **THEN** configuration validation rejects the value

### Requirement: Git branch color-disabled fallback
When terminal color output is disabled, the custom footer SHALL render the git branch as the plain text ` (branch)` without pill caps or branch icon.

#### Scenario: Color output disabled
- **WHEN** the footer renders branch `main` with terminal color output disabled
- **THEN** the directory line contains ` (main)` and no `U+E0B6`, `U+F418`, or `U+E0B4` characters
