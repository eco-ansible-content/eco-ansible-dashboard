# ECO Ansible dashboard

A public GitHub Pages dashboard for selected Ansible collection repositories. It opens on a **Health** view listing the repositories that need attention, and a **Repositories** view with issue and pull request totals, triage queues, the latest stable release and its date, each collection's declared minimum ansible-core version, and when integration tests last ran. Domain grouping and filtering, search, status filters, sorting, and expandable workflow details work entirely in the browser.

```text
Public repositories → scheduled collector → status.json → GitHub Pages
```

## Choose the collections

The dashboard is hosted in `eco-ansible-content/eco-ansible-dashboard`. It monitors 27 repositories across `ansible-collections`, `ansible`, `redhat-cop`, and `CiscoDevNet`. Repositories use nine domains: VMware, Proxmox, Cisco, Microsoft / Windows, Splunk, ServiceNow, Cloud, Database, and Validated Content.

Edit `config/repos.json` to add or remove team repositories under `groups`. Keep `organizations` empty to monitor only these explicit selections. The dashboard preserves domain order, groups rows by domain, and provides a domain filter that combines with search and status filters. Sorting applies within each domain; summary cards cover the whole team.

```json
{
  "title": "ECO Ansible",
  "organizations": [],
  "repositories": [],
  "groups": {
    "VMware": [
      "ansible-collections/vmware.vmware",
      "ansible-collections/vmware.vmware_rest"
    ],
    "Proxmox": [
      "ansible-collections/ansible.proxmox"
    ],
    "Cisco": [
      "CiscoDevNet/intersight-ansible"
    ],
    "Microsoft / Windows": [
      "ansible-collections/ansible.windows",
      "ansible-collections/microsoft.ad",
      "ansible-collections/microsoft.iis",
      "ansible-collections/microsoft.mecm",
      "ansible-collections/microsoft.scom",
      "ansible-collections/microsoft.scvmm",
      "ansible-collections/microsoft.hyperv",
      "ansible-collections/microsoft.wsl"
    ],
    "Splunk": [
      "ansible-collections/splunk.es",
      "ansible-collections/splunk.enterprise",
      "ansible-collections/splunk.itsi",
      "ansible/splunk-eda-ta"
    ],
    "ServiceNow": [
      "ansible-collections/servicenow.itsm"
    ],
    "Cloud": [
      "ansible-collections/azure",
      "ansible-collections/google.cloud",
      "ansible-collections/ansible.oci"
    ],
    "Database": [
      "ansible-collections/ansible.mysql",
      "ansible-collections/ansible.mariadb"
    ],
    "Validated Content": [
      "redhat-cop/infra.windows_ops",
      "redhat-cop/infra.mecm_ops",
      "redhat-cop/cloud.vmware_ops",
      "redhat-cop/cloud.azure_ops",
      "redhat-cop/cloud.gcp_ops"
    ]
  },
  "exclude": [
    "eco-ansible-content/eco-ansible-dashboard"
  ],
  "include_archived": false,
  "include_forks": true,
  "display_names": {
    "ansible-collections/azure": "azure.azcollection",
    "CiscoDevNet/intersight-ansible": "cisco.intersight",
    "ansible/splunk-eda-ta": "splunk-eda-ta (EDA Technology Add-on)"
  },
  "refresh_minutes": 30
}
```

The optional `repositories` list supports extra ungrouped repositories. Groups, explicit selections, and optional organization discovery are combined and deduplicated. `display_names` gives a repository a readable label while preserving its actual GitHub URL: `ansible-collections/azure` is shown as `azure.azcollection`, and the Splunk EDA Technology Add-on is labeled separately from collections.

The Cisco group shows `CiscoDevNet/intersight-ansible` as `cisco.intersight`.

### Main Contributors

The **Contributor** filter selects collections whose assigned leader or backup matches the selected person. It combines with search, domain and status filters in Health, Repositories, Needs triage, Compliance and Owners; in Needs triage it selects the collection's assigned contributors, rather than the issue author. Free-text search also matches display names and GitHub logins. Repository details show **Main Contributors** with both roles and profile links (under Activity in the floating/in-tile detail views), and the **Owners** view consolidates the same roster at the top level.

`contributors_file` loads `config/contributors.json` relative to the repository configuration. That file contains the team's explicit leader/backup assignments and six identities verified against linked public collection commits:

| Contributor | GitHub account |
| --- | --- |
| Bill Peck | [p3ck](https://github.com/p3ck) |
| Hen Yaish | [Yaish25491](https://github.com/Yaish25491) |
| Jorge Gallegos | [thekad](https://github.com/thekad) |
| Mike Morency | [mikemorency](https://github.com/mikemorency) |
| Ron Gershburg | [ronger4](https://github.com/ronger4) |
| Shahar Golshani | [shahargolshani](https://github.com/shahargolshani) |

Contributor records cover all 27 monitored repositories. WSL uses Mike Morency as leader and has no backup. Validated content uses the assignments for its corresponding domains. MariaDB uses the MySQL assignment, as confirmed by the team. IIS uses Hen Yaish as leader and has no backup. Cisco Intersight uses `ronger4` as leader and `shahargolshani` as backup. The MySQL and MariaDB backup is Mike Morency, confirmed when the team ownership spreadsheet was reviewed on 2026-12-07.

Keep `null` for an unassigned role. Do not use historical commit rankings to replace the team's assignments. **Unassigned** is available when a collection has neither role assigned.

Older snapshots without contributor data show that the data is unavailable. Each collected snapshot includes names and roles. Scheduled collection does not need access to a live spreadsheet or extra GitHub API requests. Review these assignments when responsibilities change. The assignments do not update automatically from the original spreadsheet.

**My Repos / All Repos** is a toggle beside the layout and theme controls in the header of Health, Repositories, Compliance and Owners. The label shows the current personal-filter state: My Repos when active, All Repos otherwise. The saved name is available in its tooltip. On first use, choose your name and select **Remember & filter**. The browser stores your GitHub login under `eco-person`; later clicks toggle the matching leader/backup filter without asking again. **Change name** updates the saved identity. Domain and search filters are preserved, as is the active contributor selection when switching views. Selecting another contributor turns the shortcut off. A new page load remembers the name but starts with all contributors; Reload data within the page preserves the current filter. In Needs triage the shortcut is hidden, while the shared Contributor filter remains available. No GitHub cookies, authentication, tokens or server-side identity storage are involved. If browser storage is blocked, the choice works for the current visit and the page explains that it cannot persist it. Removed or unavailable identities never silently filter the page.

### Owners view

The **Owners** tab consolidates the leader and backup roster that was previously maintained in a separate team spreadsheet; `config/contributors.json` is the source of truth, and the spreadsheet is not read at runtime. Rows keep the dashboard's domain grouping and list each repository's leader and backup with GitHub profile links, plus a coverage note that makes missing roles explicit. Owner cards above the rows summarize each person's leader and backup load across the whole team; selecting a card applies the Contributor filter to that person, and selecting it again clears it. Incomplete assignment data is marked with a plus sign in summary counts.

Search, domain and contributor filters combine as in the other views, and the view keeps its list layout. Summary counts and owner cards cover the whole team. **Download owners**, beside the ownership totals, exports the complete roster — including Not assigned values — as Markdown or CSV, regardless of active filters.

Update `config/contributors.json` when responsibilities change, and the Owners view reflects it after the next collection. Use `?view=owners` to link directly to this view.

Archived repositories are excluded by default; forks are included because a team's collection may be a fork. Private and internal repositories are never published, even when the collector's token can access them. An explicitly selected non-public repository makes collection fail.

## Publish on GitHub Pages

1. Push these files to the repository's `main` branch.
2. Open **Settings → Pages → Build and deployment → Source**, and choose **GitHub Actions**.
3. Under **Actions → Dashboard**, use **Run workflow** on `main` if the initial push ran before Pages was enabled.
4. Open the deployment URL shown under **Settings → Pages** or in the workflow's deployment.

The public site will normally be at <https://eco-ansible-content.github.io/eco-ansible-dashboard/>. Confirm the actual address in Pages settings after deployment.

The `Dashboard` workflow runs tests, collects the snapshot, uploads **only `site/`**, and deploys it through the `github-pages` environment. Refreshes are scheduled at minutes 7 and 37 of each hour (UTC by default). Repository pushes and manual workflow dispatches also refresh the site. Pull requests run tests only and do not deploy. The scheduled workflow must remain on the default branch; if you rename `main`, update the workflow's branch filters and build condition.

No personal access token or GitHub App is required for public data. GitHub Actions supplies its built-in token to the collector as `GH_TOKEN`. Credentials are used only during collection and are not included in the website or JSON. Organization policy must permit GitHub Actions, Pages, and the GitHub-owned actions used here.

Generated `site/data/status.json` is ignored by Git and deployed as part of the Pages artifact; each refresh does not create a commit. A discovery failure leaves the previous deployed website intact. Individual metric failures are published as incomplete data and shown on affected rows. Review the workflow's collection output for details.

## Run locally

Requires Python 3.10 or newer. Install the pinned YAML and version-range parser dependencies before running the collector. From the repository root:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/collect_status.py
.venv/bin/python -m http.server 8000 --directory site
```

Visit <http://localhost:8000>. Public API collection can run without a token, but GitHub allows only 60 unauthenticated requests per hour. If already signed into the GitHub CLI, use your existing session without writing credentials to a file:

```bash
GH_TOKEN="$(gh auth token)" .venv/bin/python scripts/collect_status.py
```

Never commit a token. The **Reload data** button reloads the published data and reports whether a newer snapshot was available; it does not trigger collection or bypass the workflow schedule. An overdue-collection warning links to the Dashboard workflow, where a user with repository access can request a collection on `main`. The cron interval is an intended cadence: GitHub can delay or drop scheduled runs.

## Interpret the results

- **Health:** the opening view lists only repositories that need attention. A repository is flagged when it has issues needing triage, is non-compliant with the team standards, has data-collection errors, or its integration tests failed, never completed a run on the default branch, or last ran more than 90 days ago. Repositories whose integration tests run in Azure Pipelines are never flagged for staleness or failure, because the GitHub-based collector cannot see Azure run history; they show **Unknown · Azure Pipelines**.
- **Integration tests:** the date, result, and run link of the newest completed integration-workflow run on the default branch. Pull-request runs are excluded. **Passed** means the newest completed run succeeded within the last 90 days; **Failed** means the newest completed run did not succeed; **Never run** means the workflow is configured but has no completed run; **Not configured** repeats the compliance result. Execution history does not verify configuration — the Compliance view remains the source for whether integration testing is configured at all.
- **Minimum Core:** the `requires_ansible` declaration from the default branch's `meta/runtime.yml`, linked to its source. It is a declaration of supported ansible-core versions, not a proof of runtime compatibility.
- **Release:** the latest stable GitHub release (not an Ansible Galaxy version or a prerelease) and when it was published.
- **Data error:** one or more metrics could not be collected. Missing counts remain unknown rather than becoming zero.

Integration run history covers GitHub Actions workflows identified by the compliance scan. Azure Pipelines execution is not inspected. Metrics are fetched sequentially and represent a snapshot rather than an atomic view of all repositories.

A warning appears after the snapshot is older than three expected refresh intervals (at least 90 minutes). GitHub can delay scheduled jobs and disables schedules in public repositories after 60 days without repository activity. Re-enable the workflow from Actions if necessary. Changing `refresh_minutes` updates the displayed freshness expectation; change the workflow's cron schedule too if you change the actual cadence.

## Check changes

```bash
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest discover -s tests -v
node --check site/app.js
```

Tests cover domain selection across organizations, domain validation, display labels, integration-workflow identification and latest-run selection, integration staleness handling, API pagination, private-data exclusion, incomplete metrics, the Health view's signals and deep links, and the Owners view's roster rendering and exports.

References: [GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [workflow triggers](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [workflow runs API](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-repository).

## Health view and issue triage

The dashboard opens on the **Health** view. It lists only the repositories that need attention, sorted worst-first, with a reason chip for each signal:

- **N issues need triage** — opens the Needs triage view filtered to that repository;
- **Non-compliant** — opens the Compliance view filtered to that repository;
- **Integration tests failed / never ran / stale** — links to the newest run on GitHub, or states that none completed; stale means the last successful run is older than 90 days;
- **collection errors** — one or more metrics failed to collect, with the details in the tooltip.

Repositories whose integration tests run in Azure Pipelines are never flagged for integration: their run history is not visible to the GitHub-based collector. When nothing needs attention the view says so explicitly. Use `?view=health` to link directly to this view.

The **Needs triage** view starts with a team summary: total open issues (excluding pull requests), total open pull requests, issues needing triage, and repositories with issues to triage. Below it, issues are grouped under a heading per repository showing the domain, the assigned leader/backup, the number of flagged issues and a link to the repository's unassigned issues on GitHub. Repositories with nothing to triage are hidden.

An open issue is flagged only when all of these are true:

- it was created less than 30 days ago;
- it has no assignee;
- it has no labels, or it has one of the configured needs-triage labels.

Any other label or any assignee removes an issue from the list; comments are not considered. Each issue shows the reason (**No labels** or **Needs-triage label**), its labels, comment count and age. Configure the label names with `triage.needs_triage_labels` in `config/repos.json`. Search, domain and contributor filters work together; summary totals cover the whole team. The **Needs triage** column in Repositories shows each repository's flagged count and opens this view filtered to that repository.

**Minimum Core** comes only from the current default branch's `meta/runtime.yml` `requires_ansible` field, shown exactly as declared and linked to its source. The earlier static scan of CI workflow definitions for "CI tested" Core versions was removed: it described configured coverage scraped from YAML, never execution, and the declared requirement is the meaningful signal. Default-branch declarations are not release-specific compatibility.

The interface uses a larger type scale and search field, shows detailed test and activity information only on expansion, and supports light/dark themes. It follows the system preference initially and stores an explicit theme choice in browser local storage. The redundant header logo has been removed.


## Red Hat visual language

The interface follows the [Red Hat design system](https://ux.redhat.com/) through locally defined design tokens and native HTML controls. It uses self-hosted Red Hat Display headings and Red Hat Text UI typography, neutral light/dark surfaces, a black masthead, red selected-view indicators, blue interactive elements, and shape-plus-label status indicators. It does not require the RHDS JavaScript component runtime or a third-party font CDN.

Reference guidance: [font family](https://ux.redhat.com/foundations/typography/font-family/), [colors](https://ux.redhat.com/foundations/color/), [tabs](https://ux.redhat.com/elements/tabs/style/), [buttons](https://ux.redhat.com/elements/button/style/), and [borders](https://ux.redhat.com/tokens/border/). Font sources and redistribution notices are in `site/fonts/`. `DESIGN.md` records the implemented tokens and component rules for future changes.

### Repository layouts

Use the List/Tiles button beside the theme control to switch repository layouts. List is the default; your choice is remembered in this browser. Tiles retain domain grouping, filters, metrics and source details, and use the available screen width. Repositories and Compliance share the same saved layout: changing it in either view updates both. Compliance tiles retain each domain, compliance badge, standards met, missing or unverified requirements, and View report. Health, Needs triage and Owners keep their list layout.

In Tiles, choose Floating window or In-tile panel for repository details. Both use a viewport-bounded 3:4 frame, Core & tests / Activity tabs, and internal scrolling. Direct links can select a presentation with `?details=floating` or `?details=inline`.

## Compliance view

**Download report**, beside the compliance totals, offers Markdown (.md) and CSV (.csv). Both contain one summary table with every collection's overall compliance and each requirement's result. Downloads always include all collections in compliance scope, regardless of active filters. Explicitly excluded non-collection repositories are omitted.

Checks are grouped by team standard. Each requirement in View report carries its standard ID:

| ID | Applies to | Requirement | Dashboard checks |
| --- | --- | --- | --- |
| S1 | All repos, tiered | CI calls the shared workflows from collections-standards; exact requirements depend on the repository's tier. | Collection certification, Unit tests, Unit-test Ansible Core versions, Changelog fragment check, Documentation lint, SonarCloud workflow, Shared workflow commit pins |
| S2 | All repos | Run integration tests in CI. | Integration tests |
| S3 | All repos | Use Dependabot for GitHub Actions updates. | Dependabot for GitHub Actions |
| S4 | All repos | Declare a minimum supported ansible-core version at or above the current floor. | Minimum supported Ansible Core |
| S5 | Team-owned repos (tiers 1 and 2) | Name the team's GitHub group in the default `*` rule of CODEOWNERS. | Team in CODEOWNERS |

### S1 compliance tiers

S1 follows the tiers in the [collection developer guide](https://github.com/eco-ansible-content/collections-standards/blob/main/ci-standards-collection-developer.md). Every repository is in exactly one tier:

| Check | Tier 1 — Python, owned by our team | Tier 2 — PowerShell or validated content | Tier 3 — owned by another team |
| --- | --- | --- | --- |
| Collection certification | Shared caller | Shared caller | Any certification workflow: shared caller, partner certification checker, or Azure certification |
| Unit tests | Shared caller | Not applicable | Any unit tests: shared caller, `make units`, `ansible-test units` (directly, through ansible-test-gh-action, or as an antsibull-nox `ansible-test-units` session), Azure units, or a workflow whose filename or `name:` contains unit/units |
| Unit-test Ansible Core versions | Shared units | Not applicable | Not applicable |
| Changelog fragment check | Shared caller | Shared caller | Recommended |
| Documentation lint | Shared caller | Shared caller | Recommended |
| SonarCloud workflow | Shared caller | Not applicable | Recommended |
| Shared workflow commit pins | Required | Required | Required for every shared caller in use; not applicable when there are none |

S2, S3 and S4 are not tiered: they apply to every repository in the same way. S5 applies only to repositories our team owns (tiers 1 and 2) and is Not applicable in tier 3.

A recommended check shows **Pass** when met and a neutral **Recommended** result when it is not. Recommended results never make a repository Non-compliant or Not verified, and they are not counted in **Standards met**. Their fix instructions remain in View report, and Copy results & fixes lists them under **Recommended improvements**. The Compliance view has a **Tier** filter that works together with search, domain, contributor, status and My Repos. Downloads include a Tier column.

Tiers come from explicit lists in `compliance` in config/repos.json; the [tier assignments](docs/compliance-tiers.md) list every repository. A repository may appear in at most one list; any repository on none of them is tier 1.

| Key | Tier |
| --- | --- |
| `powershell_repositories` | Tier 2 — PowerShell collection |
| `validated_content_repositories` | Tier 2 — validated content (always owned by our team) |
| `other_team_repositories` | Tier 3 — owned by another team, whatever kind of collection |

`compliance.excluded_repositories` maps a repository to the reason it is not a collection. Excluded repositories, currently `ansible/splunk-eda-ta` (an EDA add-on), receive no compliance checks and are omitted from compliance lists, totals and downloads. They remain monitored in Repositories, New issues and contributor filtering. An excluded repository cannot also appear in a tier list.

Each report records `tier`, `tier_label`, `collection_kind` and `owned` (false only for tier 3), and each check records its `standard` and `level` (`required`, `recommended` or `not_applicable`).

### Providers and shared workflows

The Compliance tab evaluates **each check in its CI provider**. In tiers 1 and 2, GitHub Actions implementations require matching reusable workflows from [collections-standards](https://github.com/eco-ansible-content/collections-standards) for certification, units/Core coverage, changelog, docs lint and SonarCloud, called directly from a collection workflow job (`jobs.<job>.uses`); local GitHub equivalents and central calls made only through an intermediate local workflow do not satisfy those adoption requirements. Tier 3 relaxes certification and unit tests as described above. Azure implementations instead use reachable pipeline commands/tasks and the explicit Azure version policy below. A mixed repository can satisfy different checks in different providers. Every collection must also declare `requires_ansible` in `meta/runtime.yml` at or above the configured minimum supported Core floor, currently **2.16**. The view retains category grouping, search, filters and sorting. Each repository's View report shows **Requirement**, **Current status**, and **Meets standard**, including the evaluated provider, evidence links and suggested fixes.

**Copy results & fixes**, beside Close report, copies a concise Markdown report: the repository name and tier, the complete requirements/current-status/results table, followed by instructions only for **failed** checks and then for unmet **recommended** checks. Those instructions include the relevant file, steps, configuration examples, and central standards links. Passing, exempt, and unverified checks remain in the table without additional explanations or fix sections. Metadata, provider details, evidence traces, and repeated verification text stay out of the copied report. It copies the report that was opened, even if a newer snapshot loads in the background. If automatic clipboard access is blocked, selectable Markdown appears inside the report for manual copying.

Failed requirements include **Fix instructions** with the candidate file, steps and verification. GitHub guidance links exclusively to collections-standards and supplies the **latest full main commit SHA resolved once per collection run**; unresolved targets/pins get no speculative caller. Azure guidance names the existing pipeline/template/script and lists exact missing versions or components, without prescribing GitHub reusable-workflow syntax. Both preserve platform, runner, credentials and unrelated jobs. A missing check with no known owner in mixed CI offers explicitly labeled GitHub and Azure options. Incomplete evidence gets investigation guidance. Other collections are not offered as examples. Instructions never modify monitored repositories.

| What is tracked | What the report shows | Requirement |
| --- | --- | --- |
| Collection certification | GitHub caller adoption, or Azure components and required/detected/missing sanity versions. | GitHub: central certification.yml (tier 3 also accepts the partner certification checker). Azure: collection build, galaxy-importer validation, ansible-lint and ansible-test sanity across the configured certification and additional sanity Core series. Versions below an explicit declared support floor are omitted for certification. |
| Unit tests | GitHub caller adoption, or Azure unit invocation. | GitHub: central units.yml (tier 3 also accepts make units, ansible-test units, or a unit/units-named workflow). Azure: reachable ansible-test units or established make units entry point. Not applicable in tier 2. |
| Unit-test Ansible Core versions | GitHub delegates coverage to shared units; Azure lists required, detected and missing series. | GitHub: central units.yml. Azure: every series in compliance.azure_pipelines.unit_core_versions must be bound to unit-test configuration. Patch pins cover their stable series; milestone does not replace devel. Integration coverage cannot fill unit gaps. Not applicable in tiers 2 and 3. |
| Integration tests | Detected testing mode and provider; source links and resolved Azure invocation chains. Execution and target coverage remain unverified. | Use an accepted action, reusable workflow, make integration, or ansible-test integration/windows-integration/network-integration. No specific Core-version set is required. |
| Changelog fragment check | GitHub caller adoption, or reachable Azure validator. | GitHub: central changelog.yml. Azure: antsibull-changelog lint or make changelog-check/changelog-lint. Actual PR-fragment enforcement must also be verified by maintainers. |
| Documentation lint | GitHub caller adoption, or Azure plugin-doc lint command. | GitHub: central docs-lint.yml. Azure: antsibull-docs lint-collection-docs with --plugin-docs. |
| SonarCloud workflow | GitHub caller adoption, or Azure scanner task lifecycle. | GitHub: central sonarcloud.yml. Azure: SonarCloudPrepare, SonarCloudAnalyze and SonarCloudPublish tasks in the same job. Not applicable in tier 2; recommended in tier 3. Secrets, coverage content and the quality gate are not verified. |
| Dependabot for GitHub Actions | Whether Dependabot configuration contains the github-actions ecosystem. | Required where GitHub workflow files exist; not applicable to Azure-only configuration. Preserve other dependency ecosystems. |
| Minimum supported Ansible Core | The requires_ansible declaration from meta/runtime.yml and whether its full stable-version range meets the current floor. | Declare a range that excludes stable Core versions below **2.16**, for example >=2.16.0. Applies to all collections in every tier. |
| Shared workflow commit pins | Every inspected collections-standards caller's ref and whether complete discovery confirms full-SHA pins. | Every central caller must use a full 40-character SHA in every tier, including optional callers in tier 3 and mixed CI. Azure jobs themselves need no GitHub pins. No central callers in an inspected Azure/mixed or tier 3 repository means not applicable; incomplete discovery remains unverified. |
| Team in CODEOWNERS | The CODEOWNERS file GitHub uses (the first of `.github/CODEOWNERS`, `CODEOWNERS`, `docs/CODEOWNERS`) and its matching default rule. | A line matching `^\*\s+.*@ansible-collections/eco-ansible-content(\s.*)?$`, for example `* @ansible-collections/eco-ansible-content`. The short `@eco-ansible-content` form and longer names such as `@ansible-collections/eco-ansible-content-bots` do not count. A missing file or rule fails; an unreadable file remains Not verified. Required in tiers 1 and 2; not applicable in tier 3. |

**Results:** green **Compliant** means all required checks are met; red **Non-compliant** means there are confirmed gaps. **Not verified** identifies incomplete/dynamic evidence or a required central workflow that is not reusable. A report can include both confirmed gaps and unverified requirements. Checks that a tier does not require show **Not applicable**; unmet tier 3 recommendations show **Recommended**.

Tier membership is an explicit policy choice in config/repos.json, rather than a guess based on the repository's dominant language, its domain group or its contributor assignments. Legacy `required_core_versions` settings no longer grant a pass or set a local compliance version floor.

`compliance.minimum_core_version` sets the **declared support floor**, separately from the test matrix owned by shared `units.yml`. Version ranges are parsed with the pinned `packaging` library: a range that still allows older stable versions fails, and contradictory ranges do not pass. Missing metadata/declarations fail; unreadable or malformed metadata and unresolved/prerelease expressions remain Not verified. Fix instructions preserve other runtime metadata and ask maintainers to declare their accurately supported range rather than infer support from CI.

**CI providers are selected per check**, independently of domain or tier. An explicit `compliance.check_providers["owner/repo"]["check_id"]` assignment takes precedence. Otherwise a verified central counterpart selects GitHub; recognized Azure evidence selects Azure; recognized local GitHub evidence selects GitHub (where central adoption remains required). With no implementation evidence, a single detected provider owns the gap; mixed CI offers both options. Positive evidence is retained when unrelated paths in the other provider are unresolved. The `azure.azcollection` display name is not evidence that a repository uses Azure Pipelines.

`compliance.azure_pipelines` in config/repos.json is the single maintained Azure version-policy source. Its `policy_source` identifies the central guide revision used to align these equivalent checks; it does not imply the central workflows can run in Azure. Review this policy when the central standards change. Missing/incomplete version policy yields **Not verified**.

| Azure policy | Required Core series |
| --- | --- |
| Certification sanity | stable-2.16, stable-2.18, stable-2.20 |
| Additional sanity | stable-2.19, stable-2.21, stable-2.22, devel |
| Unit tests | stable-2.16, stable-2.18, stable-2.19, stable-2.20, stable-2.21, stable-2.22, devel |

Optional configuration for a mixed repository and a custom Azure root (these are examples, not active assignments):

```json
{
  "check_providers": {
    "owner/repo": {"certification": "github_actions", "unit_core_versions": "azure_pipelines"}
  },
  "azure_pipeline_paths": {"owner/repo": ["ci/custom-pipeline.yml"]}
}
```

These keys belong inside `compliance`. Explicit assignments do not grant passes: the selected provider must still satisfy its check. Custom roots must be safe repository-local YAML paths. External Azure definitions/templates require investigation and are never guessed from collection names.

**Each GitHub-implemented shared check requires its matching central counterpart.** The scanner recognizes enabled job-level `uses:` calls to `eco-ansible-content/collections-standards/.github/workflows/…@ref`, verifies the public target is reusable at that exact ref, and records the evidence chain. A branch or tag can establish adoption but fails the separate **Shared workflow commit pins** check. Every collection-facing central call, including extra callers for an adopted counterpart, needs a full SHA. Fixes recommend the latest resolved SHA. Missing/unreadable targets remain **Not verified**. Folder mentions, unrelated targets and step-level pointers do not grant adoption.

Each caller names the counterpart that satisfies its requirement:

```yaml
jobs:
  certification:
    uses: eco-ansible-content/collections-standards/.github/workflows/certification.yml@<latest-commit-sha>
```

The shared workflow must declare `on: workflow_call`. A reusable-workflow job uses `jobs.<job>.uses` and cannot also contain `steps` or `runs-on`. The caller filename and job ID may differ: `changelog.yaml` can call the shared `changelog.yml`. The **target workflow** determines which requirement passes. A call to shared changelog cannot satisfy certification, and a pointer to the `.github` directory alone is insufficient. Replace `<latest-commit-sha>` with the full 40-character hash; dashboard fix instructions supply the concrete hash resolved for that snapshot.

| Central workflow | Effect on current dashboard checks |
| --- | --- |
| `certification.yml` | Satisfies collection certification. |
| `units.yml` | Satisfies unit tests and delegates Core-version policy to the shared workflow. Detected matrix versions remain visible as supporting information. |
| `changelog.yml` | Satisfies changelog fragment validation. |
| `docs-lint.yml` | Satisfies documentation lint; required in tiers 1 and 2, recommended in tier 3. |
| `sonarcloud.yml` | Satisfies SonarCloud workflow adoption; required in tier 1, recommended in tier 3, not applicable in tier 2. |

`gh-workflow-lint.yml` is internal CI for the collections-standards repository. It is excluded from collection compliance requirements and the shared-workflow pinning check. Its presence or lack of workflow_call does not block collection compliance.

The guide's collection-facing shared workflows, integration, Dependabot, and declared minimum-Core requirements are represented in the dashboard. Core support declarations do not prove runtime compatibility, just as workflow adoption does not prove passing execution.

GitHub configuration discovery reads `.github/workflows/*.yml` and `*.yaml` at the scanned commit, including files omitted from the active Actions inventory. Disabled workflows still count as configuration, with their current enablement state reported separately under CI provider sources and notes. This does not imply they will run. The scanner follows public reusable workflows one level and local composite actions up to two levels. It resolves supported flat/object matrices and includes/excludes. Versions extracted from content-actions extra_matrix_entries are identified as inferred; all detected unit versions are informational rather than a local compliance gate.

Azure discovery recognizes `azure-pipelines.yml`/`.yaml` and `azure-pipelines-*.yml`/`.yaml` roots outside template directories, plus explicit custom roots. It follows referenced local templates and statically resolvable shell calls, bounded parameters/variables, job strategy matrices, `each`/`if`, and common script arguments. Reports link invocation chains. Unreferenced scripts, comments, echoed commands, disabled steps and uninvoked function bodies do not establish coverage. Remote templates, unsupported expressions and runtime dispatch remain **Not verified** when they prevent a verdict; unknown version bindings do not become confirmed missing coverage. Core bindings from different providers are not combined to fill an Azure matrix gap.

Azure execution results, arbitrary shell behavior, and Makefile contents are not inspected. A resolved `ansible-test windows-integration` invocation does not prove dependencies, checkout paths, target aliases, or actual Windows module coverage are correct. Ordinary `integration` mode in a PowerShell collection receives an explicit Windows-coverage qualification. Repository content is parsed as data and never executed.

Compliance describes **configuration**, separately from the workflow execution results shown in Repositories. Source links identify the inspected revision. Older snapshots without compliance data remain readable and show Not verified until the updated collector runs. Use `?view=compliance` to link directly to this view.
