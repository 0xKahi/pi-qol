# Spec Delta

## MODIFIED Requirements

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

### Requirement: ANSI-compatible visible text
The custom footer SHALL produce text whose visible content can be recovered by general ANSI CSI stripping, together with removal of terminal image sequences, without altering non-ANSI characters.

#### Scenario: Styled subscription segment is stripped
- **WHEN** ANSI sequences are stripped from a styled subscription usage segment that shows the text provider label
- **THEN** the result contains the same provider labels, progress characters, percentage, and reset description as the unstyled segment

#### Scenario: Segment with provider icon is stripped
- **WHEN** ANSI and image sequences are stripped from a subscription usage segment that shows a provider icon
- **THEN** the result contains the icon's two placeholder columns, the window label, progress characters, percentage, and reset description
