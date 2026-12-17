# Collection compliance tiers

Ownership and tier assignments used by the dashboard, against the [collection developer guide](https://github.com/eco-ansible-content/collections-standards/blob/2e0a0b6a1d31797c3acc1aa3f2306ffe802dbb4d/ci-standards-collection-developer.md#compliance-tiers). The configuration source is `compliance.powershell_repositories`, `compliance.validated_content_repositories`, `compliance.other_team_repositories` and `compliance.excluded_repositories` in [config/repos.json](../config/repos.json); any repository on none of these lists is Tier 1. Leader/backup responsibilities remain a separate assignment.

- Tier 1: team-owned Python collection.
- Tier 2: team-owned PowerShell collection or validated content.
- Tier 3: owned by another team.

| Domain | Repository | Ownership | Tier |
| --- | --- | --- | --- |
| VMware | `ansible-collections/vmware.vmware` | Our team | 1 |
| VMware | `ansible-collections/vmware.vmware_rest` | Our team | 1 |
| Proxmox | `ansible-collections/ansible.proxmox` | Our team | 1 |
| Cisco | `CiscoDevNet/intersight-ansible` | Other team | 3 |
| Microsoft / Windows | `ansible-collections/ansible.windows` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.ad` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.iis` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.mecm` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.scom` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.scvmm` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.hyperv` | Our team | 2 |
| Microsoft / Windows | `ansible-collections/microsoft.wsl` | Our team | 2 |
| Splunk | `ansible-collections/splunk.es` | Our team | 1 |
| Splunk | `ansible-collections/splunk.enterprise` | Our team | 1 |
| Splunk | `ansible-collections/splunk.itsi` | Our team | 1 |
| Splunk | `ansible/splunk-eda-ta` | Not classified | Excluded — EDA add-on |
| ServiceNow | `ansible-collections/servicenow.itsm` | Our team | 1 |
| Cloud | `ansible-collections/azure` | Other team | 3 |
| Cloud | `ansible-collections/google.cloud` | Other team | 3 |
| Cloud | `ansible-collections/ansible.oci` | Our team | 1 |
| Database | `ansible-collections/ansible.mysql` | Other team | 3 |
| Database | `ansible-collections/ansible.mariadb` | Other team | 3 |
| Validated Content | `redhat-cop/infra.windows_ops` | Our team | 2 |
| Validated Content | `redhat-cop/infra.mecm_ops` | Our team | 2 |
| Validated Content | `redhat-cop/cloud.vmware_ops` | Our team | 2 |
| Validated Content | `redhat-cop/cloud.azure_ops` | Our team | 2 |
| Validated Content | `redhat-cop/cloud.gcp_ops` | Our team | 2 |

Totals: **8 Tier 1, 13 Tier 2, 5 Tier 3**, and one compliance exclusion. All 27 repositories remain monitored for repository health and issue activity.

## Evaluation status

Only the S1 shared-workflow standard is tiered. Tier 1 requires five direct central GitHub callers. Tier 2 requires direct certification, changelog and docs-lint callers and exempts units/Core coverage and SonarCloud. Tier 3 accepts recognized certification implementations (the shared caller, the partner certification checker, or Azure import validation) and recognized unit-test implementations; changelog, docs lint and SonarCloud are recommendations, and the shared unit-version matrix does not apply. Recommendations never block the verdict. S2 integration testing, S3 GitHub Actions Dependabot and S4 declared Core support remain required for every tier. S5 (the team's GitHub group in the default `*` CODEOWNERS rule) is required for team-owned repositories in tiers 1 and 2 and not applicable in tier 3.

Full-SHA pinning remains required for any configured central callers; it is not applicable when Tier 3 uses no central workflows.

The exclusion is applied now: `ansible/splunk-eda-ta` receives no collection compliance checks and is omitted from compliance lists, totals and Markdown/CSV downloads. It remains in Repositories, New issues and contributor filtering.
