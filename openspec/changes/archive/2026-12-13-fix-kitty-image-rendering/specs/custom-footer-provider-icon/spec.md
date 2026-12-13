# Spec Delta

## MODIFIED Requirements

### Requirement: Provider icon size and spacing
A shown provider icon SHALL occupy exactly two terminal columns and one row, followed by one space before the window label. The footer SHALL advance the cursor past the two image columns without overwriting those cells with literal space characters. It SHALL NOT add footer rows.

#### Scenario: Icon cells
- **WHEN** the provider icon is shown
- **THEN** the icon takes two columns, then one space, then the window label
- **AND** the footer has the same number of lines as without the icon

#### Scenario: Cell-backed Kitty terminals preserve the provider icon
- **WHEN** the provider icon is rendered on a cell-backed Kitty terminal (such as WezTerm or xterm.js)
- **THEN** the rendered line does not overwrite the icon's two occupied cells with literal spaces after placing the image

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
