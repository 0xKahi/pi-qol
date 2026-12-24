# Spec Delta

## ADDED Requirements

### Requirement: Compact fractional height
A dialog SHALL be able to opt into a maximum fraction of terminal rows for its entire rendered frame without forcing short content to fill the available space. This SHALL NOT change existing natural or half-height behavior.

#### Scenario: Both frame styles
- **WHEN** a dialog requests a 0.4 maximum on a 40-row terminal in inline or bordered presentation
- **THEN** the complete dialog occupies at most 16 rows, including controls and framing

#### Scenario: Short content
- **WHEN** a compact dialog needs fewer rows than its limit
- **THEN** no filler rows are added to reach that limit

### Requirement: Region-aware mouse routing
Dialogs SHALL be able to opt into mouse targeting by rendered filter and content bounds. The active layer SHALL take precedence. Routing SHALL preserve focus, drag capture and host fallback. Dialogs that do not opt in SHALL retain existing mouse behavior.

#### Scenario: Local coordinates
- **WHEN** a pointer event hits a rendered filter or content region
- **THEN** only that target receives it with zero-based local coordinates, rendered dimensions and unchanged screen coordinates

#### Scenario: Captured drag
- **WHEN** a filter captures a press and the pointer moves outside it
- **THEN** drags and release still reach the filter, and the next press is targeted independently

#### Scenario: Layer and fallback
- **WHEN** an active layer declines a pointer event
- **THEN** the event remains available to the host without reaching the covered filter or tab
