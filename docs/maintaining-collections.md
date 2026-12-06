# Add or remove a monitored collection

Edit **`config/collections.json`**. Each collection appears once, with its responsibilities and classification together.

```json
{
  "repository": "owner/collection",
  "domain": "Microsoft / Windows",
  "kind": "powershell",
  "tier": 2,
  "leader": "Yaish25491",
  "backup": null
}
```

Add this record to `collections`; use an existing domain, or add a new domain to the ordered `domains` array in the same file. Only public repositories are eligible. The registry's domain order controls the dashboard's category order; rows sort within categories.

| Field | Meaning |
| --- | --- |
| `repository` | Exact GitHub `owner/repository`, unique ignoring case |
| `domain` | An entry in `domains` |
| `kind` | `python`, `powershell`, `validated_content`, or excluded `addon` |
| `tier` | Confirm ownership: 1 = team-owned Python, 2 = team-owned PowerShell/validated content, 3 = another team's collection |
| `leader`, `backup` | GitHub login from `people.json`, or explicit `null` for an unassigned role; do not use the same person twice |
| `display_name` | Optional collection name when different from repository name, such as azure.azcollection |
| `compliance_exclusion` | Explicit reason to monitor health/issues but omit collection compliance; use instead of `tier` |
| `check_providers` | Optional per-check provider override (`github_actions` or `azure_pipelines`) |
| `azure_pipeline_paths` | Optional custom repository-local Azure YAML roots |
| `workflows` | Optional names/paths limiting Actions health monitoring; omitted means all active workflows |

Do not infer a tier or CI provider from the repository's organization, name or contributor. Provider detection remains dynamic per check. The registry is the source for display, domain grouping, tier assignment and leader/backup filtering; no second assignment map needs editing.

To remove a collection, delete its one record. To reassign it, change that record. Adding a new person also requires an identity in `config/people.json`, with a display name and public GitHub commit evidence URL. A missing backup stays `null`.

Validate and submit a PR:

```bash
.venv/bin/python scripts/validate_config.py
.venv/bin/python -m unittest discover -s tests -q
npm test
```

`npm run dev` uses a saved local snapshot or the representative fixture, so editing configuration alone does not recollect data. Run the collector to preview the changed inventory, or inspect the next successful collection after merge:

```bash
GH_TOKEN="$(gh auth token)" .venv/bin/python scripts/collect_status.py
```

The token belongs in your environment only. Do not put credentials in config or frontend files.
