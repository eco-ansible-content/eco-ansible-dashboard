# Monitoring reference

Configuration is maintained through the [collection registry](maintaining-collections.md) and [standards catalog](maintaining-standards.md). The internal `compliance.*` maps mentioned below are derived by the loader; maintainers edit the corresponding registry fields.

## Compliance view

The [confirmed ownership/tier mapping](compliance-tiers.md) assigns 26 collections to tiers: 11 Tier 1, 13 Tier 2 and 2 Tier 3. Azure and Google Cloud are Tier 3. These assignments are recorded in `compliance.repository_tiers` and determine check applicability and required/recommended levels. `compliance.excluded_repositories` omits `ansible/splunk-eda-ta` from collection compliance checks, totals and exports because it is an EDA add-on. All 27 repositories remain monitored in Repositories and New issues.

**Download report**, beside the compliance totals, offers Markdown (.md) and CSV (.csv). Both contain one summary table with every collection's overall compliance and each requirement's result. Downloads always include all collections in compliance scope, regardless of active filters. Explicitly excluded non-collection repositories are omitted.

The Compliance tab evaluates **each check in its CI provider and ownership tier**. Only failed required checks produce Non-compliant; unresolved required evidence produces Not verified. Recommended and informational results do not change the verdict. Reports identify the tier and label every check's level. Cards count required standards separately from recommended improvements.

| Workflow/check | Tier 1: team-owned Python | Tier 2: team-owned PowerShell / validated content | Tier 3: owned by another team |
| --- | --- | --- | --- |
| Certification | Required; direct central caller for GitHub | Required; direct central caller for GitHub | Required; an existing recognized certification workflow is accepted |
| Unit tests | Required; direct central units caller for GitHub | Not applicable | Required; local make units, ansible-test units, or a unit/units-named workflow is accepted |
| Unit Core-version coverage | Required; shared units matrix for GitHub | Not applicable | Informational; no mandatory shared matrix |
| Changelog and docs lint | Required; direct central counterparts for GitHub | Required; direct central counterparts for GitHub | Recommended; direct shared callers for GitHub |
| SonarCloud | Required; direct central caller for GitHub | Not applicable | Recommended |
| GitHub Actions Dependabot | Required where GitHub workflows exist | Required where GitHub workflows exist | Recommended where GitHub workflows exist |
| Integration testing and declared Core support | Required | Required | Required |
| Central workflow SHA pins | Required for configured central callers | Required for configured central callers | Required if central callers exist; otherwise not applicable |

A named Tier 3 workflow is evidence of configuration, not proof that tests execute or cover the intended targets. Azure equivalents remain evaluated by reachable commands/tasks, with no requirement to use GitHub caller syntax. Tier 2 unit/Sonar exemptions apply in either provider; Tier 3 does not inherit a PowerShell exemption based on language. Mixed repositories can satisfy different checks in different providers. The declared Core support floor remains **2.16**; integration testing has no mandatory Core-version matrix.

**Copy results & fixes**, beside Close report, copies a concise Markdown report: the repository name, the complete requirements/levels/current-status/results table, followed by instructions only for **failed required** checks. Recommended, informational and exempt results remain in the full table without copied fix sections. Shared units fixes are consolidated when the same caller resolves both unit-test and version-coverage failures. Those instructions include the relevant file, steps, configuration examples, and central standards links. Passing, exempt, and unverified checks remain in the table without additional explanations or fix sections. Metadata, provider details, evidence traces, and repeated verification text stay out of the copied report. It copies the report that was opened, even if a newer snapshot loads in the background. If automatic clipboard access is blocked, selectable Markdown appears inside the report for manual copying.

Failed required checks include **Fix instructions**; recommendations expose **Optional guidance**. Requirements include with the candidate file, steps and verification. GitHub guidance links exclusively to collections-standards and supplies the **latest full main commit SHA resolved once per collection run**; unresolved targets/pins get no speculative caller. Azure guidance names the existing pipeline/template/script and lists exact missing versions or components, without prescribing GitHub reusable-workflow syntax. Both preserve platform, runner, credentials and unrelated jobs. A missing check with no known owner in mixed CI offers explicitly labeled GitHub and Azure options. Incomplete evidence gets investigation guidance. Other collections are not offered as examples. Instructions never modify monitored repositories.

| What is tracked | What the report shows | Requirement |
| --- | --- | --- |
| Collection certification | GitHub caller adoption, or Azure components and required/detected/missing sanity versions. | Tiers 1/2 GitHub: direct central certification.yml; Tier 3 accepts an existing certification workflow. Azure: collection build, galaxy-importer validation, ansible-lint and ansible-test sanity across the configured certification and additional sanity Core series. Versions below an explicit declared support floor are omitted for certification. |
| Unit tests | GitHub caller adoption, or Azure unit invocation. | Tier 1 GitHub: direct central units.yml; Tier 2 exempt; Tier 3 accepts local units. Azure: reachable ansible-test units or established make units entry point. |
| Unit-test Ansible Core versions | GitHub delegates coverage to shared units; Azure lists required, detected and missing series. | Tier 1 GitHub: direct central units.yml; Tier 2 exempt; Tier 3 informational. Azure: every series in compliance.azure_pipelines.unit_core_versions must be bound to unit-test configuration. Patch pins cover their stable series; milestone does not replace devel. Integration coverage cannot fill unit gaps. |
| Integration tests | Detected testing mode and provider; source links and resolved Azure invocation chains. Execution and target coverage remain unverified. | Use an accepted action, reusable workflow, make integration, or ansible-test integration/windows-integration/network-integration. No specific Core-version set is required. |
| Changelog fragment check | GitHub caller adoption, or reachable Azure validator. | GitHub: central changelog.yml. Azure: antsibull-changelog lint or make changelog-check/changelog-lint. Actual PR-fragment enforcement must also be verified by maintainers. |
| Documentation lint | GitHub caller adoption, or Azure plugin-doc lint command. | GitHub: central docs-lint.yml. Azure: antsibull-docs lint-collection-docs with --plugin-docs. |
| SonarCloud workflow | GitHub caller adoption, or Azure scanner task lifecycle. | GitHub: central sonarcloud.yml. Azure: SonarCloudPrepare, SonarCloudAnalyze and SonarCloudPublish tasks in the same job. Tier 2 PowerShell and validated-content profiles are exempt; Tier 3 is recommended. Secrets, coverage content and the quality gate are not verified. |
| Dependabot for GitHub Actions | Whether Dependabot configuration contains the github-actions ecosystem. | Required for tiers 1/2 and recommended for tier 3 where GitHub workflow files exist; not applicable to Azure-only configuration. Preserve other dependency ecosystems. |
| Minimum supported Ansible Core | The requires_ansible declaration from meta/runtime.yml and whether its full stable-version range meets the current floor. | Declare a range that excludes stable Core versions below **2.16**, for example >=2.16.0. Applies to all collections, including PowerShell profiles. |
| Shared workflow commit pins | Every inspected collections-standards caller's ref and whether complete discovery confirms full-SHA pins. | Every central caller must use a full 40-character SHA, including in mixed CI. Azure jobs themselves need no GitHub pins. No central callers in an inspected Azure/mixed repository means not applicable; incomplete discovery remains unverified. |

**Results:** green **Compliant** means all applicable requirements are met; red **Non-compliant** means there are confirmed gaps. **Not verified** identifies incomplete/dynamic evidence or a required central workflow that is not reusable. A report can include both confirmed gaps and unverified requirements. PowerShell module collections are exempt from unit tests, their Core-version requirement, and SonarCloud; reports show those rows as **Not applicable**.

Configure every included repository in the per-collection `tier` in config/collections.json; the per-collection `kind` distinguishes PowerShell from validated-content profiles inside Tier 2. Legacy configurations without tier assignments retain standard/PowerShell evaluation for backward compatibility. Applicability is an explicit policy choice, rather than a guess based on the repository's dominant language. Legacy `required_core_versions` settings no longer grant a pass or set a local compliance version floor.

`minimum_core_version` in config/standards.json sets the **declared support floor**, separately from the test matrix owned by shared `units.yml`. Version ranges are parsed with the pinned `packaging` library: a range that still allows older stable versions fails, and contradictory ranges do not pass. Missing metadata/declarations fail; unreadable or malformed metadata and unresolved/prerelease expressions remain Not verified. Fix instructions preserve other runtime metadata and ask maintainers to declare their accurately supported range rather than infer support from CI.

**CI providers are selected per check**, independently of domain or PowerShell exemptions. An explicit `compliance.check_providers["owner/repo"]["check_id"]` assignment takes precedence. Otherwise a verified central counterpart selects GitHub; recognized Azure evidence selects Azure; recognized local GitHub evidence selects GitHub (where adoption follows the tier policy). Tier 3 recognized certification/unit evidence can select GitHub without a central caller. With no implementation evidence, a single detected provider owns the gap; mixed CI offers both options. Positive evidence is retained when unrelated paths in the other provider are unresolved. The `azure.azcollection` display name is not evidence that a repository uses Azure Pipelines.

`azure_pipelines` in config/standards.json is the single maintained Azure version-policy source. Its `policy_source` identifies the central guide revision used to align these equivalent checks; it does not imply the central workflows can run in Azure. Review this policy when the central standards change. Missing/incomplete version policy yields **Not verified**.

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
| `docs-lint.yml` | Satisfies documentation lint; required for every collection. |
| `sonarcloud.yml` | Satisfies SonarCloud workflow adoption; exempt for explicit PowerShell profiles. |

`gh-workflow-lint.yml` is internal CI for the collections-standards repository. It is excluded from collection compliance requirements and the shared-workflow pinning check. Its presence or lack of workflow_call does not block collection compliance.

The guide's collection-facing shared workflows, integration, Dependabot, and declared minimum-Core requirements are represented in the dashboard. Core support declarations do not prove runtime compatibility, just as workflow adoption does not prove passing execution.

GitHub configuration discovery reads `.github/workflows/*.yml` and `*.yaml` at the scanned commit, including files omitted from the active Actions inventory. Disabled workflows still count as configuration, with their current enablement state reported separately under CI provider sources and notes. This does not imply they will run. The scanner follows public reusable workflows one level and local composite actions up to two levels. It resolves supported flat/object matrices and includes/excludes. Versions extracted from content-actions extra_matrix_entries are identified as inferred; all detected GitHub unit versions are informational rather than a local compliance gate; Tier 3 also has no mandatory Azure unit matrix.

Azure discovery recognizes `azure-pipelines.yml`/`.yaml` and `azure-pipelines-*.yml`/`.yaml` roots outside template directories, plus explicit custom roots. It follows referenced local templates and statically resolvable shell calls, bounded parameters/variables, job strategy matrices, `each`/`if`, and common script arguments. Reports link invocation chains. Unreferenced scripts, comments, echoed commands, disabled steps and uninvoked function bodies do not establish coverage. Remote templates, unsupported expressions and runtime dispatch remain **Not verified** when they prevent a verdict; unknown version bindings do not become confirmed missing coverage. Core bindings from different providers are not combined to fill an Azure matrix gap.

Azure execution results, arbitrary shell behavior, and Makefile contents are not inspected. A resolved `ansible-test windows-integration` invocation does not prove dependencies, checkout paths, target aliases, or actual Windows module coverage are correct. Ordinary `integration` mode in a PowerShell collection receives an explicit Windows-coverage qualification. Repository content is parsed as data and never executed.

Compliance describes **configuration**, separately from the workflow execution results shown in Repositories. Source links identify the inspected revision. Older snapshots without compliance data remain readable and show Not verified until the updated collector runs. Use `?view=compliance` to link directly to this view.
