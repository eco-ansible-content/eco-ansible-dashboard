# Dashboard architecture

The dashboard has two runtimes and one data boundary:

```text
Public GitHub configuration / metadata
    → Python collector and policy evaluators
    → versioned status.json
    → React + TypeScript frontend
    → static dist/ deployed to GitHub Pages
```

## Where changes belong

| Change | Location |
| --- | --- |
| Add/remove a collection, change its tier, domain, display name, leader or backup | `config/collections.json` |
| Change a person's display name or verified GitHub identity | `config/people.json` |
| Update requirement titles, shared counterparts, tier levels, minimum Core or Azure version policy | `config/standards.json` |
| Update refresh or triage settings | `config/repos.json` |
| Change repository, issue or compliance screens | The corresponding `frontend/src/features/` folder |
| Change filters, summaries, buttons, badges or dialogs everywhere | `frontend/src/components/` |
| Change shared filter selection or sorting | `frontend/src/data/selectors.ts` |
| Change theme/layout persistence | `frontend/src/app/usePreferences.ts` |
| Change snapshot fetching, errors or reload feedback | `frontend/src/data/useSnapshot.ts` |
| Change the data contract | `frontend/src/data/snapshot.ts`, then `npm run schema` |
| Change copied/downloaded report content | `frontend/src/features/compliance/reports.ts` |
| Change evidence discovery | `scripts/compliance.py`, `scripts/compatibility.py` or `scripts/azure_ci.py` |
| Change provider evaluation | `scripts/provider_policy.py` |
| Change tier applicability/verdict aggregation | `scripts/tier_policy.py` |
| Change fix instructions | `scripts/remediation.py` |

## Boundaries

Python owns evidence, compliance verdicts, tier applicability and remediation instructions. React presents these results; it does not decide whether a collection meets CI standards. Actions execution status remains separate from configuration compliance.

`configuration.py` validates and translates the single collection registry to the collector's established internal structure. This retains the tested discovery/evaluation engine and legacy configuration support without making maintainers repeat each repository in several maps. Internal derived maps are not additional files to maintain.

`standard_definitions.py` loads the requirement catalog used by detection, tier policy and remediation counterparts. A new catalog ID must also have implemented evidence handling and tests; merely adding a title is insufficient. Provider-specific detectors and fix templates remain explicit Python code. This migration does not attempt to replace the entire compliance engine with a generic rules language.

`frontend/src/data/snapshot.ts` defines runtime Zod validation and inferred TypeScript types together. The generated `schemas/snapshot.schema.json` documents the contract. The frontend validates once before replacing the displayed snapshot. CI validates collected data before uploading a Pages artifact. Optional fields allow older snapshots; missing results stay unverified. Unknown future fields are ignored, while incompatible versions or malformed consumed fields reject the new snapshot and preserve previously loaded data.

React owns filters and screen state. Browser preferences are isolated from public data: remembered identity is a preference, never authentication. All three views use the same contributor/domain/search state and pure selectors. Repositories and Compliance share a saved layout. Reports retain the repository object that was opened while a reload may update the list behind them.

## Components and styling

Reuse `Button`, `GitHubLink`, `EmptyState`, `Dialog`, `Badge`, `ComplianceBadge` and `GroupedRepositories` instead of adding competing primitives. `Button` wraps PatternFly React. Native dialogs provide modal keyboard containment and Escape behavior; repository details add accessible section tabs. Larger feature components compose these shared primitives.

The existing Red Hat branding, local fonts, Darker palette and responsive layouts are preserved in `frontend/src/styles/dashboard.css`. PatternFly styles load before application overrides. Feature styles should use the existing semantic CSS variables, including status words/icons rather than color alone. Source links allow only HTTPS github.com URLs; snapshot text is rendered through JSX, never injected HTML.

## Local development and deployment

`npm run dev` serves the React app on port 8785. A development-only middleware reads `site/data/status.json` when available, otherwise `fixtures/dashboard.json` with an explicit fixture notice. Fixtures contain saved public results; they are not current monitoring. No GitHub token is needed for interface development. To collect live data, run the Python CLI separately. Neither fixture fallback nor local snapshots are copied into production builds.

`npm run build` creates `dist/` with hashed assets and the GitHub Pages base `/eco-ansible-dashboard/`. Navigation retains query-string links such as `?view=compliance` and `?details=inline`, avoiding server rewrite requirements. `npm run preview` serves the production build under that base; put a validated snapshot in `dist/data/status.json` first.

One publishing workflow builds the app and collects its matching snapshot into the same artifact. A failed build, collection or schema validation prevents deployment. The existing 30-minute schedule and manual dispatch remain. Branch PRs run checks without publishing. No hosted backend, database, cookie-based login or browser credential is introduced.

## Tests and migration limits

- Python detector/provider/remediation tests protect compliance behavior.
- Configuration tests cover adding/removing a collection and invalid assignments.
- React Testing Library exercises the actual components and user interactions.
- Frozen report outputs characterize the previous exporters byte for byte.
- Playwright covers desktop/mobile navigation, bounded details, reports, downloads and preferences in Chromium.
- The build and snapshot validation catch contract/asset problems.

The previous DOM-script test harness is replaced; it no longer evaluates or rewrites application source. Browser support is checked in Chromium; Safari and Firefox are not part of the automated matrix yet. Collector internals remain Python modules with established tests, rather than being rewritten alongside the interface. Future splits should follow the same evidence/policy/remediation boundaries and preserve fixture results.
