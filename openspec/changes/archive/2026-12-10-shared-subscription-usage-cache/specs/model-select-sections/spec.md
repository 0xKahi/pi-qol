# Spec Delta

## MODIFIED Requirements

### Requirement: Usage fetching and refresh
The first time the Usage section becomes active in an opening, the system SHALL request usage for every supported provider, subject to the shared cache time-to-live. The `Select Model` section alone SHALL NOT trigger usage requests. Pressing `r` in the Usage section SHALL force a refresh of the active provider tab. The section SHALL re-render when a fetch completes while the modal is open. Refreshed results SHALL also be used by the custom footer.

#### Scenario: No requests from Select Model alone
- **WHEN** the user opens the modal, picks a model, and never activates `Usage`
- **THEN** the model selector makes no usage requests

#### Scenario: Cached data is reused
- **WHEN** the user activates `Usage` and a provider's cached result is still within the time-to-live
- **THEN** the cached result is shown without a new request for that provider

#### Scenario: Manual refresh
- **WHEN** the user presses `r` on the `Claude` tab and the latest Claude fetch attempt by any pi session is more than 15 seconds old
- **THEN** Claude usage is fetched again, even if the cached result is still fresh, and the tab updates when the fetch completes

#### Scenario: Manual refresh too soon
- **WHEN** the user presses `r` on the `Claude` tab within 15 seconds of the latest Claude fetch attempt by any pi session
- **THEN** no request is made and the tab keeps showing the cached Claude result
