# ECO Ansible dashboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The Ecosystem Ansible Content team maintains selected public collection repositories across eight domains.

## Product Purpose

Show which repositories need attention, declared minimum ansible-core versions, when integration tests last ran, releases, open issue and pull request totals, and recent issues that need triage in one public dashboard.

## Capabilities and Constraints

Static HTML, CSS, and JavaScript hosted on GitHub Pages. A Python collector in GitHub Actions refreshes the public snapshot every 30 minutes. Retain the 27 configured repositories, domain filters, search, sorting, repository details, issue labels, the per-repository triage rule, source links, stale/error states, and system-aware light/dark themes. The Health view is the default landing view; per-commit GitHub Actions status and statically-scanned "CI tested" Core versions were removed at the user's request. Integration-test history is execution data from GitHub Actions; Azure Pipelines execution is not visible to the collector.

## Brand Commitments

Dark mode uses Red Hat’s Darker color palette, as explicitly requested by the user.

The user requested Red Hat design language, using https://ux.redhat.com/ as authority, while retaining the cleaner direction of the existing dashboard. Preserve the ECO Ansible name and omit the redundant letter logo. The user also requested the official Red Hat logo and a lockup matching the supplied design-system reference: hat, vertical divider, “Red Hat” above the bold dashboard name.

## Evidence on Hand

config/repos.json, the collector and tests, public GitHub metadata, and the current production dashboard. Use actual snapshots; never invent repository counts or compatibility.

## Repository layouts

The user requested an optional, persistent List/Tiles toggle beside the theme switch. Tiles retain category grouping and all repository information, use Red Hat card styling, and adapt to phone, tablet, desktop, and ultrawide space. List remains the default. Repositories and Compliance share one saved layout; the header toggle is available in both views and changes them together. Compliance tiles retain domain grouping, semantic compliance badges, standards met, missing/unverified requirements, and View report. Needs triage stays a list. Preview this change locally before pushing.

## Main contributors and filtering

Show the team's assigned leader and backup under Main Contributors in repository details, with verified public GitHub profile links. Maintain the supplied assignments for all monitored repositories in config/contributors.json; do not substitute commit-count rankings for team responsibility. Leave unassigned roles explicit. WSL is led by Mike Morency with no backup. Validated content follows its corresponding domains, and MariaDB follows the MySQL assignment as confirmed by the user. The Contributor selector combines with existing filters across all three views, and text search matches names/logins. In Needs triage, this selects the issue's collection assignments, not its author. Keep the existing Red Hat styling and responsive native filter controls. Preview locally before pushing.

## Remembered personal filter

Provide a My Repos / All Repos toggle beside the layout and theme controls in the header of Repositories and Compliance. Its label describes the current personal-filter state; the tooltip identifies the saved person. First use opens an inline name chooser using the verified contributor mapping. Remember the chosen GitHub login in this browser and allow Change name. Subsequent clicks toggle the existing Contributor filter for leader/backup assignments while retaining other filters and cross-view selection. A fresh page load remembers the identity without automatically narrowing the view. Hide the shortcut in Needs triage while retaining the shared contributor filter. Browser-storage failure must degrade to a working visit-only choice with clear feedback; unavailable identities must not activate an empty filter. This is a preference, not authentication. Preview locally before pushing.

## Compliance requirements

The Compliance view uses the existing categorized structure and evaluates each requirement in its provider. Checks map to team standards S1 (shared workflows), S2 (integration tests), S3 (Dependabot), S4 (minimum Core) and S5 (team's GitHub group in the default `*` CODEOWNERS rule; team-owned tiers 1 and 2 only, not applicable in tier 3). Only S1 is tiered, using explicit config lists: tier 1 is Python collections we own, tier 2 is PowerShell collections and validated content, and tier 3 is repositories owned by other teams. In tiers 1 and 2, GitHub implementations require direct callers of the matching collection-facing collections-standards reusable targets: certification, units/Core coverage, changelog, docs lint and SonarCloud. Tier assignments are listed in docs/compliance-tiers.md. Tier 3 accepts any recognized certification workflow and any recognized unit-test setup, and only recommends changelog, docs lint and SonarCloud; Recommended results never affect overall compliance. Azure implementations use reachable commands/tasks and the explicit Azure Core-version policy in config/repos.json. Mixed repositories route per check, not per domain or repository name; missing checks without a known owner offer both implementation options, with optional explicit per-check ownership. Preserve uncertainty for unresolved templates, commands and versions. Azure fixes identify pipeline/template/script paths, missing versions and missing components; they must not prescribe a GitHub reusable caller. Central GitHub targets must be reusable and full-SHA pinned even in mixed CI. Exclude internal gh-workflow-lint.yml. GitHub Actions Dependabot applies where GitHub workflow files exist. Preserve integration runner/target configuration and its lack of mandatory Core-version matrix. Exclude ansible/splunk-eda-ta (compliance.excluded_repositories) from collection compliance checks, totals and exports as an EDA add-on, while retaining repository health, issue activity and contributor monitoring for all 27 repositories. Tier 2 remains exempt from units/Core coverage and SonarCloud, and every shared caller must be full-SHA pinned in every tier. Every collection must declare requires_ansible at or above the configured support floor, currently 2.16. Retain ten-check reports, copy/download behavior and green/red/unverified badges, plus the neutral Recommended badge. GitHub fixes resolve the latest central main SHA once per scan and never substitute @main or a stale fallback. External Google documents and Jira tickets remain read-only. Preview locally before pushing.

## Issue triage

The Needs triage view reports team-wide totals for open issues and open pull requests. It lists, per repository, open issues created less than 30 days ago that have no assignee and either no labels or a configured needs-triage label. Comments do not clear an issue. Repositories without matching issues are hidden. The Repositories table shows each repository's flagged count and links to its section.

## Health view and integration history

The user requested a high-level Health view as the new default landing view, plus a Repositories view without the Actions or Core-support columns. The Health view lists only repositories that need attention — issues needing triage, non-compliance, collection errors, and integration tests that failed, never completed a run on the default branch, or last ran more than 90 days ago (the user raised the staleness threshold from 30 to 90 days). Azure-run integration tests are never flagged because their run history is not visible to the GitHub-based collector; they show as Unknown · Azure Pipelines. Repositories rows show needs triage, total open issues, PRs, Release, Last release date, minimum ansible core supported (the raw requires_ansible declaration linked to meta/runtime.yml), and when integration tests last ran. Per-commit GitHub Actions status was removed everywhere: rows, details, summary stat, status filter, sort option, and collector fetches. The static workflow-version scan for "CI tested" Core coverage was removed entirely. Repository detail tabs are Core & tests and Activity.
