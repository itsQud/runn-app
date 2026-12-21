# RUNN progress center

The Sites prototype is a visual reference only. The production implementation uses existing authenticated RUNN APIs, consent and plan ownership; no prototype metrics, sample races or browser training engine are shipped.

| Screen | Existing data / actions |
| --- | --- |
| Today | Calendar or clearly labelled coach proposal, insights, five athlete assessments |
| Training plan | Existing adaptive coach, complete seven-date display, saved calendar |
| Goal | GoalCard / GoalEditor and existing macrocycle |
| History | Existing ActivityList and activity detail drawer |
| Progress | Five assessments and recorded volume/adherence/fitness trends |
| Recovery | Stored wellness and private readiness/load signals, check-in |
| Forecast | Existing race forecast panel, legacy estimates if no forecast model |
| Races | Existing sourced catalog, official photos/status and goal editor |

Preferences PUT the existing consented profile using an explicit schema allowlist and POST an optional check-in. They preserve Max HR source, integration consent, existing time budgets and method. The GET proposal is recomputed by the existing engine. Saving preferences does not overwrite calendar entries. Add week fills open dates; Replace next week retains its explicit confirmation and completed-day protections. Human-trainer plan editing remains permission-controlled.

Unknown data stays unknown. A hold hides proposed sessions. Missing dates do not become prescribed rest. Distance is preferred; time remains only when the server has no supported distance. HR is displayed only when supplied by the prescription. No single form score or synthetic 0–100 bar is added. The desktop rail exposes all sections; mobile keeps Record central and a separate strip for goal, recovery, forecasts and races.

Validation: production typecheck/build; existing server suite; new presentation tests for holds, unknown days, distance and HR precedence, saved/proposed separation and routing; translation check. Production VPS deployment is a separate step, not performed by a Git push.
