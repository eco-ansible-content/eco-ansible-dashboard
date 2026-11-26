import base64
import unittest
from unittest.mock import Mock

from scripts.collect_status import APIError, GitHub
from scripts.compliance import collect_compliance, validate_policy

SLUG = "example/collection"
ROOT = ".github/workflows/ci.yml"
REQUIRED = ["2.18", "2.20", "2.21", "2.22"]


def response(text):
    return {"type": "file", "encoding": "base64", "content": base64.b64encode(text.encode()).decode()}


def evaluate(text="jobs: {}", files=None, policy=None, workflows=True, tree=None):
    api = GitHub()
    contents = {f"/repos/{SLUG}/contents/{ROOT}": text, **(files or {})}
    def data(path, params=None):
        if path == f"/repos/{SLUG}/git/trees/head":
            if isinstance(tree, Exception):
                raise tree
            return {"tree": [{"path": key.split('/contents/', 1)[1], "type": "blob"} for key in contents if '/contents/' in key and key.startswith(f'/repos/{SLUG}/')] } if tree is None else tree
        if path not in contents:
            raise APIError(404, "Not found")
        value = contents[path]
        if isinstance(value, Exception):
            raise value
        return response(value) if isinstance(value, str) else value
    api.data = Mock(side_effect=data)
    inventory = workflows if isinstance(workflows, list) else [{"path": ROOT, "state": "active"}] if workflows else None
    result = collect_compliance(api, {"full_name": SLUG, "default_branch": "main"}, inventory, "head", policy)
    return {item["id"]: item for item in result["checks"]}, result, api


def unit_workflow(matrix="ansible: [stable-2.18, stable-2.20, stable-2.21, stable-2.22]", binding="${{ matrix.ansible }}"):
    return f"""jobs:
  units:
    strategy:
      matrix: {{{matrix}}}
    steps:
      - uses: ansible-community/ansible-test-gh-action@release/v1
        with:
          testing-type: units
          ansible-core-version: '{binding}'
"""


class ComplianceTests(unittest.TestCase):
    def test_workflow_files_are_scanned_without_active_inventory(self):
        workflow = "jobs: {call: {uses: 'ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v4.0.0'}}"
        for inventory in ([], [{"path": ROOT, "state": "disabled_inactivity"}], None):
            checks, report, _ = evaluate(workflow, workflows=inventory)
            self.assertEqual(checks["S2"]["status"], "pass")
            self.assertEqual(report["providers"][0]["name"], "GitHub Actions")
        self.assertIn("enablement", report["providers"][0]["notes"][0])

    def test_arbitrary_yaml_workflow_name_and_certification_job_id(self):
        workflow = "jobs: {call: {uses: 'ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v4.0.0'}}"
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/.github/workflows/arbitrary.yaml": workflow}, workflows=[])
        self.assertEqual(checks["S2"]["status"], "pass")

    def test_mixed_providers_preserve_positive_github_integration(self):
        workflow = """jobs:
  call:
    uses: ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v4.0.0
  integration:
    steps:
    - uses: ansible-community/ansible-test-gh-action@release/v1
      with:
        testing-type: integration
        ansible-core-version: '${{ matrix.ansible }}'
        target-python-version: '${{ matrix.python }}'
"""
        files = {
            f"/repos/{SLUG}/contents/azure-pipelines.yaml": "jobs: [{template: missing.yml}]",
            "/repos/ansible-collections/partner-certification-checker": {"private": False},
            "/repos/ansible-collections/partner-certification-checker/contents/.github/workflows/certification-reusable.yml": "jobs: {}",
        }
        checks, report, _ = evaluate(workflow, files, {"powershell_repositories": [SLUG]}, workflows=[])
        self.assertEqual(checks["S4"]["status"], "pass")
        self.assertEqual(checks["S3"]["status"], "not_applicable")
        self.assertEqual({item["id"] for item in report["providers"]}, {"github_actions", "azure_pipelines"})
        self.assertTrue(any("Windows module coverage" in note for note in checks["S4"]["notes"]))
        self.assertEqual(checks["S6"]["status"], "fail")
        self.assertEqual(checks["S7"]["status"], "fail")
        self.assertEqual([check["id"] for check in report["checks"] if check["status"] == "fail"], ["S6", "S7"])

    def test_azure_provider_is_not_inferred_from_domain_or_exemptions(self):
        tree = {"tree": [{"path": "ci/azure-pipelines-tests.yaml", "type": "blob"}]}
        files = {f"/repos/{SLUG}/contents/ci/azure-pipelines-tests.yaml": "steps: [{bash: ansible-test windows-integration}]"}
        checks, report, _ = evaluate(files=files, workflows=[], tree=tree)
        self.assertEqual([item["id"] for item in report["providers"]], ["azure_pipelines"])
        self.assertEqual(checks["S4"]["status"], "pass")
        self.assertNotEqual(checks["S3"]["status"], "not_applicable")

    def test_unavailable_or_truncated_file_inventory_does_not_claim_missing(self):
        for tree in (APIError(403, "Denied"), {"tree": [], "truncated": True}):
            checks, _, _ = evaluate(tree=tree)
            self.assertEqual(checks["S2"]["status"], "unknown")

    def test_missing_requirements_are_red_not_green(self):
        checks, result, _ = evaluate()
        self.assertEqual(result["state"], "non_compliant")
        self.assertTrue(all(item["status"] == "fail" for item in checks.values()))

    def test_flat_unit_matrix_covers_required_versions(self):
        checks, _, _ = evaluate(unit_workflow())
        self.assertEqual(checks["S3"]["status"], "pass")
        self.assertEqual(checks["S5"]["status"], "pass")

    def test_object_matrix_and_exclusions(self):
        matrix = "versions: [{python: '3.11', ansible: stable-2.18}, {ansible: stable-2.20}, {ansible: stable-2.21}, {ansible: stable-2.22}]"
        checks, _, _ = evaluate(unit_workflow(matrix, "${{ matrix.versions.ansible }}"))
        self.assertEqual(checks["S5"]["status"], "pass")
        checks, result, _ = evaluate(unit_workflow(matrix + ", exclude: [{versions: {ansible: stable-2.22}}]", "${{ matrix.versions.ansible }}"))
        self.assertEqual(checks["S5"]["status"], "fail")
        self.assertIn("2.22", result["missing_versions"])

    def test_integration_versions_do_not_satisfy_units(self):
        root = unit_workflow("ansible: [stable-2.18]") + """  integration:
    steps:
      - uses: ansible-community/ansible-test-gh-action@release/v1
        with: {testing-type: integration, ansible-core-version: '2.22'}
"""
        checks, result, _ = evaluate(root)
        self.assertEqual(checks["S4"]["status"], "pass")
        self.assertIn("2.22", result["missing_versions"])
        self.assertEqual(checks["S5"]["status"], "fail")

    def test_devel_and_milestone_do_not_replace_releases(self):
        checks, result, _ = evaluate(unit_workflow("ansible: [stable-2.18, devel, milestone]"))
        self.assertEqual(result["missing_versions"], ["2.20", "2.21", "2.22"])
        self.assertEqual(checks["S5"]["status"], "fail")

    def test_powershell_exemptions_are_explicit_and_only_units(self):
        checks, _, _ = evaluate(policy={"powershell_repositories": [SLUG]})
        self.assertEqual(checks["S3"]["status"], "not_applicable")
        self.assertEqual(checks["S5"]["status"], "not_applicable")
        self.assertEqual(checks["S4"]["status"], "fail")

    def test_workflow_names_echoes_comments_and_disabled_steps_are_not_evidence(self):
        root = """name: Units Integration Certification Changelog
jobs:
  test:
    steps:
      - run: echo 'ansible-test units'
      - run: '# make integration'
      - if: false
        run: ansible-test units
  disabled:
    if: false
    uses: ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v6
"""
        checks, _, _ = evaluate(root)
        self.assertTrue(all(checks[key]["status"] == "fail" for key in ("S2", "S3", "S4", "S6")))

    def test_certification_and_changelog_named_reusables(self):
        root = """jobs:
  certification:
    uses: ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v6
  changelog:
    uses: ansible-network/github_actions/.github/workflows/changelog.yml@main
"""
        checks, _, _ = evaluate(root)
        self.assertEqual(checks["S2"]["status"], "pass")
        self.assertEqual(checks["S6"]["status"], "pass")

    def test_dependabot_requires_actions_ecosystem(self):
        path = f"/repos/{SLUG}/contents/.github/dependabot.yml"
        checks, _, _ = evaluate(files={path: 'version: 2\nupdates: [{package-ecosystem: pip}]'})
        self.assertEqual(checks["S7"]["status"], "fail")
        checks, _, _ = evaluate(files={path: 'version: 2\nupdates: [{package-ecosystem: github-actions}]'})
        self.assertEqual(checks["S7"]["status"], "pass")

    def test_generating_a_release_changelog_is_not_a_fragment_check(self):
        checks, _, _ = evaluate("jobs: {release: {steps: [{uses: 'example/release-changelog-builder@v1'}]}}")
        self.assertEqual(checks["S6"]["status"], "fail")
        checks, _, _ = evaluate("jobs: {check: {steps: [{uses: 'ansible/ansible-content-actions/.github/actions/ansible_validate_changelog@main'}]}}")
        self.assertEqual(checks["S6"]["status"], "pass")

    def test_read_errors_are_unknown_not_missing(self):
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/{ROOT}": APIError(403, "Denied")})
        self.assertEqual(checks["S2"]["status"], "unknown")
        self.assertEqual(checks["S3"]["status"], "unknown")
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/.github/dependabot.yml": APIError(403, "Denied")})
        self.assertEqual(checks["S7"]["status"], "unknown")

    def test_runtime_matrix_is_not_claimed_missing_or_complete(self):
        root = unit_workflow().replace('{ansible: [stable-2.18, stable-2.20, stable-2.21, stable-2.22]}', "'${{ fromJSON(needs.setup.outputs.matrix) }}'")
        checks, _, _ = evaluate(root)
        self.assertEqual(checks["S5"]["status"], "unknown")

    def test_content_actions_extra_entries_are_marked_inferred(self):
        root = """jobs:
  units:
    uses: ansible/ansible-content-actions/.github/workflows/unit.yaml@main
    with:
      extra_matrix_entries: '["unit-py3.11-2.18", "unit-py3.13-2.20", "unit-py3.13-2.21", "unit-py3.14-2.22"]'
"""
        checks, _, _ = evaluate(root)
        self.assertEqual(checks["S3"]["status"], "pass")
        self.assertEqual(checks["S5"]["status"], "pass")
        self.assertEqual(checks["S5"]["confidence"], "inferred")

    def test_local_reusable_inputs_and_make_commands(self):
        root = """jobs:
  units:
    strategy: {matrix: {ansible: [2.18, 2.20, 2.21, 2.22]}}
    uses: ./.github/workflows/units.yml
    with: {ansible-core-version: '${{ matrix.ansible }}'}
"""
        called = """jobs:
  units:
    env: {ANSIBLE_CORE_VERSION: '${{ inputs.ansible-core-version }}'}
    steps: [{run: make units}]
"""
        checks, _, _ = evaluate(root, {f"/repos/{SLUG}/contents/.github/workflows/units.yml": called})
        self.assertEqual(checks["S5"]["status"], "pass")

    def test_private_reusable_is_never_read(self):
        root = "jobs: {test: {uses: 'secret/ci/.github/workflows/test.yml@main'}}"
        checks, _, api = evaluate(root, {"/repos/secret/ci": {"private": True}})
        self.assertEqual(checks["S3"]["status"], "unknown")
        self.assertFalse(any('/repos/secret/ci/contents/' in call.args[0] for call in api.data.call_args_list))

    def test_azure_script_can_supply_integration_evidence(self):
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/azure-pipelines.yml": "steps: [{script: make integration}]"})
        self.assertEqual(checks["S4"]["status"], "pass")

    def test_azure_templates_are_unverified_instead_of_missing(self):
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/azure-pipelines.yml": "jobs: [{template: templates/windows.yml}]"})
        self.assertEqual(checks["S4"]["status"], "unknown")

    def test_local_composite_action_preserves_matrix_inputs(self):
        root = """jobs:
  units:
    strategy: {matrix: {ansible: [2.18, 2.20, 2.21, 2.22]}}
    steps:
      - uses: ./.github/actions/test
        with: {core: '${{ matrix.ansible }}'}
"""
        action = """runs:
  using: composite
  steps:
    - uses: ansible-community/ansible-test-gh-action@release/v1
      with: {testing-type: units, ansible-core-version: '${{ inputs.core }}'}
"""
        checks, _, _ = evaluate(root, {f"/repos/{SLUG}/contents/.github/actions/test/action.yml": action})
        self.assertEqual(checks["S3"]["status"], "pass")
        self.assertEqual(checks["S5"]["status"], "pass")

    def test_complete_powershell_configuration_is_green(self):
        root = """jobs:
  certification:
    uses: ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v6
  integration:
    steps: [{run: ansible-test integration}]
  changelog:
    steps: [{run: antsibull-changelog lint}]
"""
        files = {f"/repos/{SLUG}/contents/.github/dependabot.yml": "updates: [{package-ecosystem: github-actions}]"}
        checks, result, _ = evaluate(root, files, {"powershell_repositories": [SLUG]})
        self.assertEqual(result["state"], "compliant")
        self.assertEqual(sum(check["status"] == "pass" for check in checks.values()), 4)

    def test_policy_validation(self):
        for policy in ({"required_core_versions": []}, {"required_core_versions": [2.20]}, {"powershell_repositories": "all"}):
            with self.assertRaises(ValueError):
                validate_policy(policy)

    def test_invalid_optional_yaml_fields_do_not_crash_collection(self):
        checks, _, _ = evaluate("jobs: {units: {with: bad, steps: [{run: make units}]}}",
                                {f"/repos/{SLUG}/contents/.github/dependabot.yml": "updates: null"})
        self.assertEqual(checks["S3"]["status"], "pass")
        self.assertEqual(checks["S7"]["status"], "fail")

    def test_malformed_yaml_is_not_a_definite_missing_check(self):
        checks, _, _ = evaluate("jobs: [unclosed")
        self.assertEqual(checks["S3"]["status"], "unknown")

    def test_full_standard_profile_and_configurable_required_versions(self):
        root = unit_workflow("ansible: [stable-2.22]") + """  certification:
    uses: ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v6
  integration:
    steps: [{run: make integration}]
  changelog:
    steps: [{run: antsibull-changelog lint}]
"""
        _, result, _ = evaluate(root, {f"/repos/{SLUG}/contents/.github/dependabot.yml": "updates: [{package-ecosystem: github-actions}]"}, {"required_core_versions": ["2.22"]})
        self.assertEqual(result["state"], "compliant")


if __name__ == "__main__":
    unittest.main()
