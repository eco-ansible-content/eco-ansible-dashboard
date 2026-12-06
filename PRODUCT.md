# ECO Ansible dashboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The Ecosystem Ansible Content team maintains selected public collection repositories across eight domains.

## Product Purpose

Show repository health, declared Ansible Core support, configured CI coverage, releases, open pull requests, and new issues that may need triage in one public dashboard.

## Capabilities and Constraints

React and TypeScript frontend built with Vite and hosted on GitHub Pages; Python collector retained. A Python collector in GitHub Actions refreshes the public snapshot every 30 minutes. Retain the 27 configured repositories, domain filters, search, Actions filters, sorting, repository details, issue labels, approved triage heuristic, source links, stale/error states, and system-aware light/dark themes. CI coverage is configuration, not a claim that tests passed.

## Brand Commitments

Dark mode uses Red Hat’s Darker color palette, as explicitly requested by the user.

The user requested Red Hat design language, using https://ux.redhat.com/ as authority, while retaining the cleaner direction of the existing dashboard. Preserve the ECO Ansible name and omit the redundant letter logo. The user also requested the official Red Hat logo and a lockup matching the supplied design-system reference: hat, vertical divider, “Red Hat” above the bold dashboard name.

## Evidence on Hand

config/repos.json, the collector and tests, public GitHub metadata, and the current production dashboard. Use actual snapshots; never invent repository counts or compatibility.

## Repository layouts

The user requested an optional, persistent List/Tiles toggle beside the theme switch. Tiles retain category grouping and all repository information, use Red Hat card styling, and adapt to phone, tablet, desktop, and ultrawide space. List remains the default. Repositories and Compliance share one saved layout; the header toggle is available in both views and changes them together. Compliance tiles retain domain grouping, semantic compliance badges, standards met, missing/unverified requirements, and View report. New issues stays a list. Preview this change locally before pushing.

## Main contributors and filtering

Show the team's assigned leader and backup under Main Contributors in repository details, with verified public GitHub profile links. Maintain the supplied assignments for all monitored repositories in config/people.json and config/collections.json; do not substitute commit-count rankings for team responsibility. Leave unassigned roles explicit. WSL is led by Mike Morency with no backup. Validated content follows its corresponding domains, and MariaDB follows the MySQL assignment as confirmed by the user. The Contributor selector combines with existing filters across all three views, and text search matches names/logins. In New issues, this selects the issue's collection assignments, not its author. Keep the existing Red Hat styling and responsive native filter controls. Preview locally before pushing.

## Remembered personal filter

Provide a My Repos / All Repos toggle beside the layout and theme controls in the header of Repositories and Compliance. Its label describes the current personal-filter state; the tooltip identifies the saved person. First use opens an inline name chooser using the verified contributor mapping. Remember the chosen GitHub login in this browser and allow Change name. Subsequent clicks toggle the existing Contributor filter for leader/backup assignments while retaining other filters and cross-view selection. A fresh page load remembers the identity without automatically narrowing the view. Hide the shortcut in New issues while retaining the shared contributor filter. Browser-storage failure must degrade to a working visit-only choice with clear feedback; unavailable identities must not activate an empty filter. This is a preference, not authentication. Preview locally before pushing.

## Compliance requirements

The team-confirmed classification is recorded in config/collections.json and docs/compliance-tiers.md: 11 Tier 1, 13 Tier 2 and 2 Tier 3 collections; Azure and Google Cloud are Tier 3. Apply classification to requirements, verdicts and fixes. Tier 1 requires direct shared GitHub counterparts. Tier 2 exempts units/Core coverage and SonarCloud for both PowerShell and validated content. Tier 3 accepts existing certification/unit implementations, makes changelog/docs/SonarCloud/Dependabot recommended, and treats unit-version coverage as informational. Only required failures/uncertainty affect the overall verdict. Preserve per-check Azure equivalents, required integration/support-floor checks and existing full-SHA pinning. Show tiers and levels in reports and exports; copy fixes only for failed required checks. Exclude ansible/splunk-eda-ta from collection compliance checks, totals and exports as an EDA add-on, while retaining repository health, issue activity and contributor monitoring for all 27 repositories.

The Compliance view uses the existing categorized structure and evaluates each requirement in its provider. GitHub implementations require the five matching collection-facing collections-standards reusable targets: certification, units/Core coverage, changelog, docs lint and SonarCloud. Azure implementations use reachable commands/tasks and the explicit Azure Core-version policy in config/repos.json. Mixed repositories route per check, not per domain or repository name; missing checks without a known owner offer both implementation options, with optional explicit per-check ownership. Preserve uncertainty for unresolved templates, commands and versions. Azure fixes identify pipeline/template/script paths, missing versions and missing components; they must not prescribe a GitHub reusable caller. Central GitHub targets must be reusable and full-SHA pinned even in mixed CI. Exclude internal gh-workflow-lint.yml. GitHub Actions Dependabot applies where GitHub workflow files exist. Preserve integration runner/target configuration and its lack of mandatory Core-version matrix. PowerShell profiles remain exempt from units/Core coverage and SonarCloud. Every collection must declare requires_ansible at or above the configured support floor, currently 2.16. Retain ten-check reports, copy/download behavior and green/red/unverified badges. GitHub fixes resolve the latest central main SHA once per scan and never substitute @main or a stale fallback. External Google documents and Jira tickets remain read-only. Preview locally before pushing.
