# ECO Ansible dashboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The Ecosystem Ansible Content team maintains selected public collection repositories across eight domains.

## Product Purpose

Show repository health, declared Ansible Core support, configured CI coverage, releases, open pull requests, and new issues that may need triage in one public dashboard.

## Capabilities and Constraints

Static HTML, CSS, and JavaScript hosted on GitHub Pages. A Python collector in GitHub Actions refreshes the public snapshot every 30 minutes. Retain the 26 configured repositories, domain filters, search, Actions filters, sorting, repository details, issue labels, approved triage heuristic, source links, stale/error states, and system-aware light/dark themes. CI coverage is configuration, not a claim that tests passed.

## Brand Commitments

Dark mode uses Red Hat’s Darker color palette, as explicitly requested by the user.

The user requested Red Hat design language, using https://ux.redhat.com/ as authority, while retaining the cleaner direction of the existing dashboard. Preserve the ECO Ansible name and omit the redundant letter logo. The user also requested the official Red Hat logo and a lockup matching the supplied design-system reference: hat, vertical divider, “Red Hat” above the bold dashboard name.

## Evidence on Hand

config/repos.json, the collector and tests, public GitHub metadata, and the current production dashboard. Use actual snapshots; never invent repository counts or compatibility.

## Repository layouts

The user requested an optional, persistent List/Tiles toggle beside the theme switch. Tiles retain category grouping and all repository information, use Red Hat card styling, and adapt to phone, tablet, desktop, and ultrawide space. List remains the default. Preview this change locally before pushing.

## Compliance requirements

Add a third Compliance view using the existing categorized repository-list structure. Require adoption of the five collection-facing collections-standards reusable workflows: certification, units/Core coverage, changelog, docs lint, and SonarCloud. Exclude the internal-only gh-workflow-lint.yml from compliance requirements and pin checks. Each must point at its matching verified central target; local alternatives do not grant compliance. A required central file without workflow_call is a central blocker, not a pass, and must never receive an invalid copyable caller. Integration and Dependabot retain local evidence rules. Explicit PowerShell profiles are exempt from units/Core coverage and SonarCloud. Every collection must declare requires_ansible in meta/runtime.yml at or above the configured stable Core support floor, currently 2.16, separately from shared test-version policy. Every central workflow caller must also use a full commit-SHA pin; branch/tag refs fail a separate pinning requirement. Show green/red badges, preserve unknown evidence, and provide per-repository reports and team exports for all ten checks. Copied fixes pin callers to the latest standards main commit SHA resolved for each collection run; never substitute @main or a hardcoded historical SHA. The CI standards Google document and Jira ticket are read-only references. Preview locally before pushing.
