# custom-footer-provider-icon Specification

## Purpose

Show a compact provider logo in place of the text provider label in the custom footer's subscription usage segment when the terminal can display images, falling back to the text label otherwise.

## Requirements

### Requirement: Provider icon configuration
The custom footer SHALL support `display.subscriptionProviderIcon` accepting exactly `"auto"` or `"none"`, defaulting to `"auto"` when omitted. Any other value SHALL fail configuration validation.

#### Scenario: Setting omitted
- **WHEN** custom-footer configuration omits `display.subscriptionProviderIcon`
- **THEN** the resolved value is `"auto"`

#### Scenario: Supported values
- **WHEN** `display.subscriptionProviderIcon` is `"auto"` or `"none"`
- **THEN** configuration validation succeeds

#### Scenario: Unsupported value
- **WHEN** `display.subscriptionProviderIcon` is `"always"`
- **THEN** configuration validation fails

### Requirement: Provider icon replaces the text label
When `display.subscriptionProviderIcon` is `"auto"`, the subscription usage segment is shown, and the terminal supports the Kitty graphics protocol, the footer SHALL render the current provider's logo in place of the text provider label. All other segment parts SHALL keep their order, content, and styling.

#### Scenario: Claude on a Kitty terminal
- **WHEN** the current model uses Claude subscription usage, the setting is `"auto"`, and the terminal supports Kitty graphics
- **THEN** the segment starts with the Claude logo instead of the text `Claude`, followed by the window label, bar, percentage, and reset text

#### Scenario: Each supported provider has a logo
- **WHEN** the current provider is Claude, OpenAI Codex, or OpenCode Go and the icon is shown
- **THEN** the logo for that provider is rendered

### Requirement: Text label fallback
The footer SHALL render the existing text provider label, with its existing styling, when `display.subscriptionProviderIcon` is `"none"` or when the terminal does not support the Kitty graphics protocol, including inside tmux.

#### Scenario: Icon disabled
- **WHEN** `display.subscriptionProviderIcon` is `"none"`
- **THEN** the segment shows the text provider label and contains no image sequence

#### Scenario: Terminal without Kitty graphics
- **WHEN** the setting is `"auto"` and the terminal does not support Kitty graphics
- **THEN** the segment shows the text provider label and contains no image sequence and no reserved columns

### Requirement: Provider icon size and spacing
A shown provider icon SHALL occupy exactly two terminal columns and one row, followed by one space before the window label. The footer SHALL advance the cursor past the two image columns without overwriting those cells with literal space characters. It SHALL NOT add footer rows.

#### Scenario: Icon cells
- **WHEN** the provider icon is shown
- **THEN** the icon takes two columns, then one space, then the window label
- **AND** the footer has the same number of lines as without the icon

#### Scenario: Cell-backed Kitty terminals preserve the provider icon
- **WHEN** the provider icon is rendered on a cell-backed Kitty terminal (such as WezTerm or xterm.js)
- **THEN** the rendered line does not overwrite the icon's two occupied cells with literal spaces after placing the image

### Requirement: Provider icon assets
Provider logos SHALL be packaged with the extension as transparent images with no background fill outside the logo. Rendering SHALL NOT read image files from disk, use the network, or require runtime image-decoding dependencies. The OpenAI Codex logo SHALL be a badge in the Codex provider color `#10B981` with a white knot. The OpenCode Go logo SHALL use the OpenCode dark logo variant. The Claude logo SHALL keep its original colors.

#### Scenario: Installed from published payload
- **WHEN** the extension is installed from its published payload and an icon is shown
- **THEN** the logo renders without additional files or dependencies

#### Scenario: Codex logo is visible on dark themes
- **WHEN** the OpenAI Codex logo is shown
- **THEN** it is drawn as a `#10B981` badge with a white knot, not a black shape

### Requirement: Stats line width with provider icon
The rendered stats line SHALL never exceed the available width and SHALL never contain a partially truncated image sequence. When the stats line with the icon would not fit, the footer SHALL render the segment with the text label and apply the existing truncation.

#### Scenario: Narrow terminal
- **WHEN** the provider icon is enabled and the stats line would exceed the available width
- **THEN** the stats line contains no image sequence, uses the text label, and is truncated with the existing ellipsis
- **AND** its visible width does not exceed the available width

### Requirement: Provider icon cleanup
The footer SHALL remove the provider icon image it placed when the footer is disposed, when the session shuts down, or when the custom footer disables itself. Switching to a model without a shown subscription segment or narrowing the terminal so the icon falls back to text SHALL leave no provider icon visible. Rendering the footer SHALL NOT write image deletion escapes directly to the terminal outside Pi's synchronized render output.

#### Scenario: Footer disabled at runtime
- **WHEN** the custom footer is disabled while a provider icon is shown
- **THEN** the provider icon no longer appears in the terminal

#### Scenario: Switching to a non-subscription model
- **WHEN** a provider icon is shown and the user switches to a model with no subscription usage segment
- **THEN** no provider icon remains visible in the footer
- **AND** no deletion escape is written directly to the terminal outside a synchronized render frame

#### Scenario: Narrow terminal falls back from provider icon to text
- **WHEN** a provider icon is shown and the terminal narrows so the stats line falls back to the text provider label
- **THEN** no provider icon remains visible in the footer
- **AND** no deletion escape is written directly to the terminal outside a synchronized render frame
