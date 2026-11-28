# Spec Delta

## MODIFIED Requirements

### Requirement: First-line agent badge
When `display.agentName` is enabled, the custom footer SHALL render the normalized agent name in bold and inverse styling at the start of the first line's text, after any animated icon, with one styled padding space on each side and without literal brackets. One normal, unstyled separator space SHALL appear between the badge's trailing padding and the existing directory segment. When the display option is disabled, the existing first-line content SHALL remain unchanged.

#### Scenario: Agent-name display is enabled
- **WHEN** `display.agentName` is `true`
- **THEN** the first footer line's text content begins with the bold, inverse-styled current agent name
- **AND** the badge contains no added square brackets
- **AND** one bold, inverse-styled space appears before and after the name
- **AND** one normal, unstyled space separates the trailing badge padding from the directory icon and basename

#### Scenario: Agent-name display is enabled with an animated icon
- **WHEN** `display.agentName` is `true` and an animated icon is shown
- **THEN** the animated icon and one unstyled space precede the agent badge

#### Scenario: Agent-name display is disabled
- **WHEN** `display.agentName` is `false`
- **THEN** no agent-name badge or separator is rendered
- **AND** the directory remains the first visible text segment, preceded only by the animated icon and its separator space when an animated icon is shown
