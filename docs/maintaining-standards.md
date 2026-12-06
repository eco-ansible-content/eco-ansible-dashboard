# Update the monitored standards

Start with the [collection developer guide](https://github.com/eco-ansible-content/collections-standards/blob/main/ci-standards-collection-developer.md). Standards changes are reviewed policy changes, not automatic adoption of arbitrary new central files. `gh-workflow-lint.yml` remains internal to the standards repository.

## Compare the guide

```bash
GH_TOKEN="$(gh auth token)" .venv/bin/python scripts/check_standards.py
```

This read-only command prints the latest main SHA and a guide diff against `reviewed_guide_commit`. It does not modify policy or any external document. Read the relevant shared workflows/examples too when their behavior or matrices change without a guide change. The current guide does not replace separately maintained integration and minimum-Core requirements.

## Make the smallest relevant change

| Standards change | Edit |
| --- | --- |
| Required/recommended/exempt classification | `checks.<check_id>.tiers` in `config/standards.json` |
| Shared workflow counterpart | `checks.<check_id>.shared_workflow` in the same file; review matching remediation template |
| Human-readable requirement title | `checks.<check_id>.title` in the same file; IDs remain stable |
| Minimum declared Core support floor | `minimum_core_version` in the same file |
| Azure equivalent Core versions | `azure_pipelines` version lists and their policy-source URL in the same file |
| New invocation/template syntax or provider support | Python detector (`compliance.py` / `azure_ci.py`), evaluator (`provider_policy.py`), and fixture tests |
| New check or changed acceptance semantics | Implement evidence gathering, provider evaluation and remediation in Python, register the ID in `standard_definitions.py`, and add positive/negative/unknown tests |
| Changed guidance/caller syntax | `scripts/remediation.py` and its tests |

Every check has explicit tier 1, 2 and 3 levels: `required`, `recommended`, `informational` or `not_applicable`. Only required failures affect the overall verdict. Do not move policy into React. Provider exceptions remain per collection/check; tiers do not imply GitHub or Azure.

A shared caller must target its matching workflow under `jobs.<job>.uses`; directory mentions, steps, unrelated counterparts or unreadable targets are insufficient. Resolve the target at its exact ref and verify `workflow_call`. Fix instructions continue to use the latest verified full main SHA resolved per collection run, as requested by the team. This is separate from `reviewed_guide_commit`, which records human policy review rather than the suggested caller pin.

Keep Azure fixes specific to missing versions/components in the existing pipeline. Mixed CI must retain per-check ownership and uncertainty. Exempt and recommended requirements must not become blocking accidentally. Do not reference other collection repositories as remediation examples.

## Verify and document

1. Add or update Python tests for accepted, rejected, missing and unresolved evidence. Include affected tiers and CI providers. Test the generated fix instructions alongside the verdict.
2. Run the checks below. For a contract change, update `snapshot.ts`, regenerate its JSON schema and test old snapshots explicitly.
3. Refresh a real snapshot for affected collections and inspect their report locally. Interface-only fixtures do not establish current compliance.
4. Update `reviewed_guide_commit` to the guide revision you reviewed, and describe intentional differences in the PR. Update `docs/compliance-tiers.md` / monitoring documentation when policy changes.

```bash
.venv/bin/python scripts/validate_config.py
.venv/bin/python -m unittest discover -s tests -q
npm test
npm run build
npm run validate:snapshot -- site/data/status.json
```

The frontend automatically renders the supplied check titles, levels, verdicts, evidence and fixes. A policy-only change should normally require no React edits.
