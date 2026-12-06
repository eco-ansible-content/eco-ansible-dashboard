# Confirmed collection compliance tiers

Ownership and tier assignments confirmed by the team on 2026-12-03, against the [collection developer guide](https://github.com/eco-ansible-content/collections-standards/blob/2e0a0b6a1d31797c3acc1aa3f2306ffe802dbb4d/ci-standards-collection-developer.md#compliance-tiers). The configuration source is the per-collection `tier` and per-collection `compliance_exclusion` in [config/collections.json](../config/collections.json). Leader/backup responsibilities remain a separate assignment.

- Tier 1: team-owned Python collection.
- Tier 2: team-owned PowerShell collection or validated content.
- Tier 3: owned by another team.

| Domain | Repository | Confirmed ownership | Tier |
| --- | --- | --- | --- |
| VMware | `ansible-collections/vmware.vmware` | Our team | 1 |
| VMware | `ansible-collections/vmware.vmware_rest` | Our team | 1 |
| Proxmox | `ansible-collections/ansible.proxmox` | Our team | 1 |
| Cisco | `CiscoDevNet/intersight-ansible` | Our team | 1 |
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
| Database | `ansible-collections/ansible.mysql` | Our team | 1 |
| Database | `ansible-collections/ansible.mariadb` | Our team | 1 |
| Validated Content | `redhat-cop/infra.windows_ops` | Our team | 2 |
| Validated Content | `redhat-cop/infra.mecm_ops` | Our team | 2 |
| Validated Content | `redhat-cop/cloud.vmware_ops` | Our team | 2 |
| Validated Content | `redhat-cop/cloud.azure_ops` | Our team | 2 |
| Validated Content | `redhat-cop/cloud.gcp_ops` | Our team | 2 |

Totals: **11 Tier 1, 13 Tier 2, 2 Tier 3**, and one compliance exclusion. All 27 repositories remain monitored for repository health and issue activity.

## Evaluation status

The collector applies this mapping to requirement levels, verdicts and remediation. Tier 1 requires five direct central GitHub callers. Tier 2 requires direct certification, changelog and docs-lint callers and exempts units/Core coverage and SonarCloud. Tier 3 accepts recognized local certification/unit implementations; changelog, docs lint, SonarCloud and GitHub Actions Dependabot are recommendations. Tier 3 unit-version coverage is informational. Recommendations never block the verdict.

Existing provider-specific Azure equivalents remain supported per check, independently of ownership. Integration testing and the declared Core support floor remain required for all collection tiers. Full-SHA pinning remains required for any configured central callers; it is not applicable when Tier 3 uses no central workflows. Fix instructions preserve the existing full latest-main-SHA policy and link only to collections-standards. Copy results & fixes includes the full results/levels table and fixes for failed required checks only.

The exclusion is applied now: `ansible/splunk-eda-ta` receives no collection compliance checks and is omitted from compliance lists, totals and Markdown/CSV downloads. It remains in Repositories, New issues and contributor filtering.
