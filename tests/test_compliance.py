import base64
import unittest
from pathlib import Path
from unittest.mock import Mock

from scripts.collect_status import APIError, GitHub, configured_repositories, load_config
from scripts.compliance import CENTRAL_REQUIRED, CENTRAL_WORKFLOWS, collect_compliance, validate_policy

SLUG = "example/collection"
ROOT = ".github/workflows/ci.yml"
CENTRAL = "eco-ansible-content/collections-standards"
CENTRAL_SHA = "262daf453f9213ba9761dfa54624be8b9ed41555"
CODEOWNERS_FILES = {f"/repos/{SLUG}/contents/.github/CODEOWNERS": "* @ansible-collections/eco-ansible-content\n"}


def response(text):
    return {"type": "file", "encoding": "base64", "content": base64.b64encode(text.encode()).decode()}


def evaluate(text="jobs: {}", files=None, policy=None, workflows=True, tree=None):
    api = GitHub()
    contents = {**central_files(), f"/repos/{CENTRAL}": {"private": False},
                f"/repos/{CENTRAL}/commits/main": {"sha": "a" * 40},
                f"/repos/{SLUG}/contents/{ROOT}": text, **(files or {})}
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


def central_files(units=None):
    reusable = 'on: {workflow_call: {}}\n'
    definitions = {
        "certification.yml": reusable + "jobs: {certification: {steps: [{run: echo centrally-managed-check}]}}",
        "changelog.yml": reusable + "jobs: {changelog: {uses: 'ansible-network/github_actions/.github/workflows/changelog.yml@pinned'}}",
        "units.yml": reusable + (units or unit_workflow()),
        "docs-lint.yml": reusable + "jobs: {lint: {steps: [{run: antsibull-docs lint-collection-docs}]}}",
        "sonarcloud.yml": reusable + "jobs: {sonar: {steps: [{run: echo analysis}]}}",
        "gh-workflow-lint.yml": reusable + "jobs: {lint: {steps: [{run: actionlint}]}}",
    }
    return {f"/repos/{CENTRAL}": {"private": False}, **{
        f"/repos/{CENTRAL}/contents/.github/workflows/{name}": text for name, text in definitions.items()}}


def central_caller(*names, ref=CENTRAL_SHA):
    return 'jobs:\n' + ''.join(f"  call_{index}:\n    uses: {CENTRAL}/.github/workflows/{name}@{ref}\n" for index, name in enumerate(names))


class ComplianceTests(unittest.TestCase):
    def test_configured_tiers_cover_every_monitored_repo_or_explicit_exclusion(self):
        config = load_config(Path(__file__).parents[1] / 'config/repos.json')
        policy = config['compliance']
        exclusions = policy['excluded_repositories']
        repositories = set(configured_repositories(config))
        self.assertTrue(set(exclusions) <= repositories)
        self.assertIn('ansible/splunk-eda-ta', exclusions)
        for key in ('powershell_repositories', 'validated_content_repositories', 'other_team_repositories'):
            self.assertTrue(set(policy[key]) <= repositories - set(exclusions), key)
        self.assertEqual(set(policy['validated_content_repositories']), set(config['groups']['Validated Content']))
        self.assertEqual(set(policy['other_team_repositories']), {
            'CiscoDevNet/intersight-ansible', 'ansible-collections/azure', 'ansible-collections/google.cloud',
            'ansible-collections/ansible.mysql', 'ansible-collections/ansible.mariadb'})

    def test_excluded_addon_has_no_checks_or_compliance_api_requests(self):
        checks, report, api = evaluate(policy={'excluded_repositories': {SLUG.upper(): 'EDA add-on'}})
        self.assertEqual(checks, {})
        self.assertEqual(report['state'], 'excluded')
        self.assertEqual(report['exclusion_reason'], 'EDA add-on')
        api.data.assert_not_called()

    def test_owned_tiers_require_direct_counterpart_even_when_indirect_target_is_valid(self):
        root = 'jobs: {wrapper: {uses: ./.github/workflows/wrapper.yml}}'
        files = {f'/repos/{SLUG}/contents/.github/workflows/wrapper.yml': central_caller('units.yml')}
        checks, report, _ = evaluate(root, files, workflows=[{'path': ROOT}],
                                     tree={'tree': [{'path': ROOT, 'type': 'blob'}]})
        self.assertEqual(checks['unit_tests']['status'], 'fail')
        self.assertIn('indirect', checks['unit_tests']['observed'])
        self.assertTrue(any(not call['direct'] for call in report['standards_workflows']))

    def test_exclusion_policy_rejects_invalid_or_conflicting_assignments(self):
        invalid = [
            {'excluded_repositories': []}, {'excluded_repositories': {'invalid': 'reason'}},
            {'excluded_repositories': {SLUG: ''}}, {'excluded_repositories': {SLUG: True}},
            {'excluded_repositories': {SLUG: 'one', SLUG.upper(): 'two'}},
            {'other_team_repositories': [SLUG], 'excluded_repositories': {SLUG.upper(): 'excluded'}},
        ]
        for policy in invalid:
            with self.subTest(policy=policy), self.assertRaises(ValueError):
                validate_policy(policy)

    def test_central_callers_pass_only_their_corresponding_standards(self):
        checks, report, api = evaluate(central_caller('certification.yml', 'units.yml', 'changelog.yml'), central_files())
        for key in ('certification', 'unit_tests', 'unit_core_versions', 'changelog'):
            self.assertEqual(checks[key]['status'], 'pass')
            self.assertTrue(any(source.get('chain_label') == 'Reusable workflow chain' for source in checks[key]['sources']))
        self.assertEqual(checks['integration_tests']['status'], 'fail')
        self.assertEqual(checks['dependabot']['status'], 'fail')
        self.assertEqual(len(report['standards_workflows']), 3)
        self.assertTrue(all(item['sha_pinned'] for item in report['standards_workflows']))
        calls = [call for call in api.data.call_args_list if f'/repos/{CENTRAL}/contents/' in call.args[0]]
        self.assertTrue(calls)
        self.assertEqual(sum(call.args[1]['ref'] == CENTRAL_SHA for call in calls), 3)

    def test_central_units_delegates_version_policy_and_reports_the_called_matrix(self):
        checks, report, _ = evaluate(central_caller('units.yml', ref='0.0.1'), central_files(unit_workflow('ansible: [stable-2.18]')))
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_core_versions']['status'], 'pass')
        self.assertEqual(checks['unit_core_versions']['basis'], 'centralized_workflow')
        self.assertEqual(checks['unit_core_versions']['confidence'], 'delegated')
        self.assertEqual(report['missing_versions'], [])
        self.assertIn('stable-2.18', checks['unit_core_versions']['observed'])
        self.assertIn('managed by the shared units workflow', checks['unit_core_versions']['observed'])
        self.assertFalse(report['standards_workflows'][0]['sha_pinned'])
        self.assertTrue(any('/0.0.1/' in part['url'] for source in checks['unit_core_versions']['sources'] for part in source.get('chain', [])))

    def test_counterpart_is_determined_by_target_not_the_caller_filename(self):
        root = central_caller('changelog.yml')
        files = {**central_files(), f'/repos/{SLUG}/contents/.github/workflows/certification.yml': root}
        checks, _, _ = evaluate(files=files)
        self.assertEqual(checks['certification']['status'], 'fail')
        self.assertEqual(checks['changelog']['status'], 'pass')
        # A .yaml caller can call a .yml target, and the local job ID is arbitrary.
        files = {**central_files(), f'/repos/{SLUG}/contents/.github/workflows/changelog.yaml': root}
        checks, _, _ = evaluate(files=files)
        self.assertEqual(checks['changelog']['status'], 'pass')

    def test_folder_reference_missing_ref_and_expression_ref_do_not_pass(self):
        for pointer in (f'{CENTRAL}/.github@main', f'{CENTRAL}/.github/workflows/certification.yml',
                        f'{CENTRAL}/.github/workflows/certification.yml@',
                        f'{CENTRAL}/.github/workflows/certification.yml@${{{{ matrix.ref }}}}'):
            checks, _, _ = evaluate('jobs: {call: {uses: "' + pointer + '"}}', central_files())
            self.assertNotEqual(checks['certification']['status'], 'pass')

    def test_missing_short_ref_does_not_fall_back_to_main(self):
        target = f'/repos/{CENTRAL}/contents/.github/workflows/certification.yml'
        checks, report, api = evaluate(central_caller('certification.yml', ref='26'), {**central_files(), target: APIError(404, 'Invalid ref')})
        self.assertEqual(checks['certification']['status'], 'unknown')
        self.assertEqual(report['standards_workflows'][0]['status'], 'not_verified')
        self.assertFalse(any(call.args[1].get('ref') == 'main' for call in api.data.call_args_list if len(call.args) > 1))

    def test_reports_use_descriptive_identifiers(self):
        _, report, _ = evaluate()
        self.assertEqual([check['id'] for check in report['checks']], ['certification', 'unit_tests', 'integration_tests', 'unit_core_versions', 'changelog', 'docs_lint', 'sonarcloud', 'dependabot', 'minimum_core_version', 'workflow_pins', 'codeowners'])

    def test_central_branches_and_tags_are_accepted_and_reported(self):
        for ref in ('main', '0.0.2', 'release/stable', 'v1.0+build'):
            checks, report, _ = evaluate(central_caller('certification.yml', ref=ref), central_files())
            self.assertEqual(checks['certification']['status'], 'pass')
            self.assertEqual(report['standards_workflows'][0]['ref'], ref)
            self.assertFalse(report['standards_workflows'][0]['sha_pinned'])
            self.assertEqual(checks['workflow_pins']['status'], 'fail')

    def test_central_docs_or_sonar_are_not_blanket_compliance_approval(self):
        for name, standard in (('docs-lint.yml', 'docs_lint'), ('sonarcloud.yml', 'sonarcloud')):
            checks, report, _ = evaluate(central_caller(name), central_files())
            self.assertEqual(checks[standard]['status'], 'pass')
            self.assertTrue(all(check['status'] == 'fail' for key, check in checks.items() if key not in {standard, 'workflow_pins'}))
            self.assertEqual(checks['workflow_pins']['status'], 'pass')
            self.assertEqual(report['standards_workflows'][0]['workflow'], name)

    def test_central_calls_must_be_enabled_job_calls_and_not_step_uses_or_comments(self):
        reference = f'{CENTRAL}/.github/workflows/certification.yml@{CENTRAL_SHA}'
        for root in (f'# uses: {reference}\njobs: {{}}', f'jobs: {{call: {{if: false, uses: {reference}}}}}', f'jobs: {{test: {{steps: [{{uses: {reference}}}]}}}}'):
            checks, report, _ = evaluate(root, central_files())
            self.assertEqual(checks['certification']['status'], 'fail')
            self.assertEqual(report['standards_workflows'], [])

    def test_reusable_job_cannot_also_have_steps_or_runs_on(self):
        reference = f'{CENTRAL}/.github/workflows/certification.yml@{CENTRAL_SHA}'
        for extra in ('steps: []', 'runs-on: ubuntu-latest'):
            checks, _, _ = evaluate(f'jobs: {{call: {{uses: {reference}, {extra}}}}}', central_files())
            self.assertNotEqual(checks['certification']['status'], 'pass')

    def test_unavailable_non_reusable_or_empty_central_target_is_not_green(self):
        target = f'/repos/{CENTRAL}/contents/.github/workflows/certification.yml'
        for value in (APIError(404, 'Not found'), APIError(403, 'Denied'), 'jobs: {test: {steps: [{run: echo test}]}}', 'on: {workflow_call: {}}\njobs: {}'):
            checks, report, _ = evaluate(central_caller('certification.yml'), {**central_files(), target: value})
            self.assertEqual(checks['certification']['status'], 'unknown')
            self.assertEqual(report['standards_workflows'][0]['status'], 'not_verified')

    def test_complete_centralized_powershell_profile_still_requires_integration_and_dependabot(self):
        root = central_caller('certification.yml', 'changelog.yml', 'docs-lint.yml') + '  integration:\n    steps: [{run: make integration}]\n'
        files = {**central_files(), f'/repos/{SLUG}/contents/.github/dependabot.yml': 'updates: [{package-ecosystem: github-actions}]',
                 f'/repos/{SLUG}/contents/meta/runtime.yml': 'requires_ansible: ">=2.16.0"', **CODEOWNERS_FILES}
        checks, report, _ = evaluate(root, files, {'powershell_repositories': [SLUG]})
        self.assertEqual(report['state'], 'compliant')
        self.assertEqual(checks['unit_tests']['status'], 'not_applicable')
        self.assertEqual(checks['unit_core_versions']['status'], 'not_applicable')
        self.assertEqual(checks['sonarcloud']['status'], 'not_applicable')

    def test_workflow_files_are_scanned_without_active_inventory(self):
        workflow = central_caller('certification.yml')
        for inventory in ([], [{"path": ROOT, "state": "disabled_inactivity"}], None):
            checks, report, _ = evaluate(workflow, central_files(), workflows=inventory)
            self.assertEqual(checks["certification"]["status"], "pass")
            self.assertEqual(report["providers"][0]["name"], "GitHub Actions")
        self.assertIn("enablement", report["providers"][0]["notes"][0])

    def test_arbitrary_yaml_workflow_name_and_certification_job_id(self):
        workflow = central_caller('certification.yml')
        checks, _, _ = evaluate(files={**central_files(), f"/repos/{SLUG}/contents/.github/workflows/arbitrary.yaml": workflow}, workflows=[])
        self.assertEqual(checks["certification"]["status"], "pass")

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
        self.assertEqual(checks["integration_tests"]["status"], "pass")
        self.assertEqual(checks["unit_tests"]["status"], "not_applicable")
        self.assertEqual({item["id"] for item in report["providers"]}, {"github_actions", "azure_pipelines"})
        self.assertTrue(any("Windows module coverage" in note for note in checks["integration_tests"]["notes"]))
        self.assertEqual(checks["changelog"]["status"], "unknown")
        self.assertEqual(checks["dependabot"]["status"], "fail")
        self.assertEqual([check["id"] for check in report["checks"] if check["status"] == "fail"], ["certification", "dependabot", "minimum_core_version", "codeowners"])

    def test_azure_provider_is_not_inferred_from_domain_or_exemptions(self):
        tree = {"tree": [{"path": "ci/azure-pipelines-tests.yaml", "type": "blob"}]}
        files = {f"/repos/{SLUG}/contents/ci/azure-pipelines-tests.yaml": "steps: [{bash: ansible-test windows-integration}]"}
        checks, report, _ = evaluate(files=files, workflows=[], tree=tree)
        self.assertEqual([item["id"] for item in report["providers"]], ["azure_pipelines"])
        self.assertEqual(checks["integration_tests"]["status"], "pass")
        self.assertNotEqual(checks["unit_tests"]["status"], "not_applicable")

    def test_unavailable_or_truncated_file_inventory_does_not_claim_missing(self):
        for tree in (APIError(403, "Denied"), {"tree": [], "truncated": True}):
            checks, _, _ = evaluate(tree=tree)
            self.assertEqual(checks["certification"]["status"], "unknown")

    def test_missing_requirements_are_red_not_green(self):
        checks, result, _ = evaluate()
        self.assertEqual(result["state"], "non_compliant")
        self.assertTrue(all(item["status"] == "fail" for key, item in checks.items() if key != 'workflow_pins'))
        self.assertEqual(checks['workflow_pins']['status'], 'unknown')

    def test_complete_local_unit_matrix_no_longer_passes(self):
        checks, _, _ = evaluate(unit_workflow())
        self.assertEqual(checks["unit_tests"]["status"], "fail")
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")
        self.assertIn("does not satisfy", checks["unit_core_versions"]["observed"])
        for version in ('2.18', '2.20', '2.21', '2.22'):
            self.assertIn(version, checks["unit_core_versions"]["observed"])

    def test_object_matrix_and_exclusions(self):
        matrix = "versions: [{python: '3.11', ansible: stable-2.18}, {ansible: stable-2.20}, {ansible: stable-2.21}, {ansible: stable-2.22}]"
        checks, _, _ = evaluate(unit_workflow(matrix, "${{ matrix.versions.ansible }}"))
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")
        self.assertIn("stable-2.22", checks["unit_core_versions"]["observed"])
        checks, result, _ = evaluate(unit_workflow(matrix + ", exclude: [{versions: {ansible: stable-2.22}}]", "${{ matrix.versions.ansible }}"))
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")
        self.assertNotIn("stable-2.22", checks["unit_core_versions"]["observed"])

    def test_integration_versions_do_not_satisfy_units(self):
        root = unit_workflow("ansible: [stable-2.18]") + """  integration:
    steps:
      - uses: ansible-community/ansible-test-gh-action@release/v1
        with: {testing-type: integration, ansible-core-version: '2.22'}
"""
        checks, result, _ = evaluate(root)
        self.assertEqual(checks["integration_tests"]["status"], "pass")
        self.assertNotIn("stable-2.22", checks["unit_core_versions"]["observed"])
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")

    def test_devel_and_milestone_do_not_replace_a_central_caller(self):
        checks, result, _ = evaluate(unit_workflow("ansible: [stable-2.18, devel, milestone]"))
        self.assertEqual(result["missing_versions"], [])
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")

    def test_powershell_exemptions_are_explicit_and_only_units(self):
        checks, _, _ = evaluate(policy={"powershell_repositories": [SLUG]})
        self.assertEqual(checks["unit_tests"]["status"], "not_applicable")
        self.assertEqual(checks["unit_core_versions"]["status"], "not_applicable")
        self.assertEqual(checks["integration_tests"]["status"], "fail")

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
        self.assertTrue(all(checks[key]["status"] == "fail" for key in ("certification", "unit_tests", "integration_tests", "changelog")))

    def test_direct_third_party_certification_and_changelog_do_not_pass(self):
        root = """jobs:
  certification:
    uses: ansible-collections/partner-certification-checker/.github/workflows/certification-reusable.yml@v6
  changelog:
    uses: ansible-network/github_actions/.github/workflows/changelog.yml@main
"""
        checks, _, _ = evaluate(root)
        self.assertNotEqual(checks["certification"]["status"], "pass")
        self.assertNotEqual(checks["changelog"]["status"], "pass")

    def test_dependabot_requires_actions_ecosystem(self):
        path = f"/repos/{SLUG}/contents/.github/dependabot.yml"
        checks, _, _ = evaluate(files={path: 'version: 2\nupdates: [{package-ecosystem: pip}]'})
        self.assertEqual(checks["dependabot"]["status"], "fail")
        checks, _, _ = evaluate(files={path: 'version: 2\nupdates: [{package-ecosystem: github-actions}]'})
        self.assertEqual(checks["dependabot"]["status"], "pass")

    def test_generating_a_release_changelog_is_not_a_fragment_check(self):
        checks, _, _ = evaluate("jobs: {release: {steps: [{uses: 'example/release-changelog-builder@v1'}]}}")
        self.assertEqual(checks["changelog"]["status"], "fail")
        checks, _, _ = evaluate("jobs: {check: {steps: [{uses: 'ansible/ansible-content-actions/.github/actions/ansible_validate_changelog@main'}]}}")
        self.assertEqual(checks["changelog"]["status"], "fail")
        self.assertTrue(checks["changelog"]["sources"])

    def test_read_errors_are_unknown_not_missing(self):
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/{ROOT}": APIError(403, "Denied")})
        self.assertEqual(checks["certification"]["status"], "unknown")
        self.assertEqual(checks["unit_tests"]["status"], "unknown")
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/.github/dependabot.yml": APIError(403, "Denied")})
        self.assertEqual(checks["dependabot"]["status"], "unknown")

    def test_runtime_matrix_cannot_replace_a_central_caller(self):
        root = unit_workflow().replace('{ansible: [stable-2.18, stable-2.20, stable-2.21, stable-2.22]}', "'${{ fromJSON(needs.setup.outputs.matrix) }}'")
        checks, _, _ = evaluate(root)
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")

    def test_content_actions_extra_entries_are_marked_inferred(self):
        root = """jobs:
  units:
    uses: ansible/ansible-content-actions/.github/workflows/unit.yaml@main
    with:
      extra_matrix_entries: '["unit-py3.11-2.18", "unit-py3.13-2.20", "unit-py3.13-2.21", "unit-py3.14-2.22"]'
"""
        checks, _, _ = evaluate(root)
        self.assertNotEqual(checks["unit_tests"]["status"], "pass")
        self.assertNotEqual(checks["unit_core_versions"]["status"], "pass")
        self.assertIn("inferred", checks["unit_core_versions"]["observed"])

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
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")
        self.assertIn("stable-2.22", checks["unit_core_versions"]["observed"])

    def test_private_reusable_is_never_read(self):
        root = "jobs: {test: {uses: 'secret/ci/.github/workflows/test.yml@main'}}"
        checks, _, api = evaluate(root, {"/repos/secret/ci": {"private": True}})
        self.assertEqual(checks["unit_tests"]["status"], "unknown")
        self.assertFalse(any('/repos/secret/ci/contents/' in call.args[0] for call in api.data.call_args_list))

    def test_azure_script_can_supply_integration_evidence(self):
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/azure-pipelines.yml": "steps: [{script: make integration}]"})
        self.assertEqual(checks["integration_tests"]["status"], "pass")

    def test_azure_templates_are_unverified_instead_of_missing(self):
        checks, _, _ = evaluate(files={f"/repos/{SLUG}/contents/azure-pipelines.yml": "jobs: [{template: templates/windows.yml}]"})
        self.assertEqual(checks["integration_tests"]["status"], "unknown")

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
        self.assertEqual(checks["unit_tests"]["status"], "fail")
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")
        self.assertIn("stable-2.22", checks["unit_core_versions"]["observed"])

    def test_legacy_powershell_configuration_is_not_green(self):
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
        self.assertNotEqual(result["state"], "compliant")
        self.assertNotEqual(checks["certification"]["status"], "pass")
        self.assertNotEqual(checks["changelog"]["status"], "pass")
        self.assertEqual(checks["integration_tests"]["status"], "pass")
        self.assertEqual(checks["dependabot"]["status"], "pass")

    def test_policy_validation(self):
        for policy in ([], {"powershell_repositories": "all"}, {"powershell_repositories": ["invalid"]}):
            with self.assertRaises(ValueError):
                validate_policy(policy)

    def test_invalid_optional_yaml_fields_do_not_crash_collection(self):
        checks, _, _ = evaluate("jobs: {units: {with: bad, steps: [{run: make units}]}}",
                                {f"/repos/{SLUG}/contents/.github/dependabot.yml": "updates: null"})
        self.assertEqual(checks["unit_tests"]["status"], "fail")
        self.assertEqual(checks["dependabot"]["status"], "fail")

    def test_malformed_yaml_is_not_a_definite_missing_check(self):
        checks, _, _ = evaluate("jobs: [unclosed")
        self.assertEqual(checks["unit_tests"]["status"], "unknown")

    def test_full_central_profile_ignores_legacy_local_version_policy(self):
        root = central_caller(*CENTRAL_WORKFLOWS) + """  integration:
    steps: [{run: make integration}]
"""
        _, result, _ = evaluate(root, {**central_files(), f"/repos/{SLUG}/contents/.github/dependabot.yml": "updates: [{package-ecosystem: github-actions}]", f'/repos/{SLUG}/contents/meta/runtime.yml': 'requires_ansible: ">=2.16.0"', **CODEOWNERS_FILES}, {"required_core_versions": ["99.99"]})
        self.assertEqual(result["state"], "compliant")
        self.assertEqual(result["required_core_versions"], [])

    def test_latest_sha_is_used_for_every_generated_shared_fix(self):
        _, result, api = evaluate()
        self.assertEqual(result['remediation_standards_sha'], 'a' * 40)
        for check in result['checks']:
            if check['id'] in CENTRAL_REQUIRED:
                self.assertIn('@' + 'a' * 40, check['remediation_plan']['example']['content'])
        self.assertEqual(sum(call.args[0].endswith('/commits/main') for call in api.data.call_args_list), 1)

    def test_azure_unit_and_changelog_commands_use_azure_policy(self):
        text = 'steps: [{script: ansible-test units}, {script: antsibull-changelog lint}, {script: ansible-test integration}]'
        checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/azure-pipelines.yml': text})
        for kind in ('unit_tests', 'changelog'):
            self.assertEqual(checks[kind]['status'], 'pass')
            self.assertEqual(checks[kind]['evaluation_provider'], 'azure_pipelines')
        self.assertEqual(checks['unit_core_versions']['status'], 'unknown')
        self.assertEqual(checks['integration_tests']['status'], 'pass')

    def test_collection_facing_central_workflows_have_required_checks(self):
        self.assertEqual(set(CENTRAL_WORKFLOWS), {'certification.yml', 'units.yml', 'changelog.yml', 'docs-lint.yml', 'sonarcloud.yml'})
        root = 'jobs: {local: {steps: [{run: antsibull-docs lint-collection-docs}, {run: sonar-scanner}, {run: actionlint}]}}'
        checks, _, _ = evaluate(root)
        for kind in ('docs_lint', 'sonarcloud'):
            self.assertEqual(checks[kind]['status'], 'fail')

    def test_internal_lint_is_not_a_requirement_and_is_not_fetched(self):
        target = f'/repos/{CENTRAL}/contents/.github/workflows/gh-workflow-lint.yml'
        files = {target: 'on: {push: {}}\njobs: {lint: {steps: [{run: actionlint}]}}'}
        for caller in ('jobs: {}', central_caller('gh-workflow-lint.yml')):
            checks, report, api = evaluate(caller, files)
            self.assertNotIn('workflow_lint', checks)
            self.assertFalse(any('gh-workflow-lint.yml' in call.args[0] for call in api.data.call_args_list))
            self.assertNotIn('gh-workflow-lint.yml', str(report))

    def test_no_new_workflow_gets_credit_from_the_wrong_counterpart_or_invalid_target(self):
        for filename, kind in (('docs-lint.yml', 'docs_lint'), ('sonarcloud.yml', 'sonarcloud')):
            target = f'/repos/{CENTRAL}/contents/.github/workflows/{filename}'
            checks, _, _ = evaluate(central_caller(filename), {target: 'jobs: {lint: {steps: []}}'})
            self.assertEqual(checks[kind]['status'], 'unknown')
            for other in ('docs_lint', 'sonarcloud'):
                if other != kind:
                    self.assertNotEqual(checks[other]['status'], 'pass')

    def test_sonar_exemption_requires_explicit_powershell_profile(self):
        checks, _, _ = evaluate(policy={'powershell_repositories': [SLUG]})
        self.assertEqual(checks['sonarcloud']['status'], 'not_applicable')
        self.assertEqual(checks['docs_lint']['status'], 'fail')

    def test_an_otherwise_complete_collection_passes_without_the_internal_lint(self):
        root = central_caller(*CENTRAL_WORKFLOWS) + '  integration:\n    steps: [{run: make integration}]\n'
        files = {f'/repos/{SLUG}/contents/.github/dependabot.yml': 'updates: [{package-ecosystem: github-actions}]',
                 f'/repos/{SLUG}/contents/meta/runtime.yml': 'requires_ansible: ">=2.16.0"', **CODEOWNERS_FILES,
                 f'/repos/{CENTRAL}/contents/.github/workflows/gh-workflow-lint.yml': 'on: [push, pull_request]\njobs: {lint: {steps: [{run: actionlint}]}}'}
        for extra in ('', f'  internal_lint:\n    uses: {CENTRAL}/.github/workflows/gh-workflow-lint.yml@main\n'):
            checks, report, _ = evaluate(root + extra, files)
            self.assertEqual(report['state'], 'compliant')
            self.assertEqual(len(checks), 11)
            self.assertTrue(all(check['status'] == 'pass' for check in checks.values()))
            self.assertNotIn('workflow_lint', checks)

    def test_a_non_reusable_required_workflow_still_blocks_compliance(self):
        target = f'/repos/{CENTRAL}/contents/.github/workflows/docs-lint.yml'
        checks, _, _ = evaluate(files={target: 'on: [push]\njobs: {lint: {steps: []}}'})
        self.assertEqual(checks['docs_lint']['status'], 'unknown')
        self.assertIn('Central blocker', checks['docs_lint']['observed'])
        self.assertNotIn('example', checks['docs_lint']['remediation_plan'])

    def test_declared_core_floor_is_separate_from_shared_test_version_coverage(self):
        checks, report, _ = evaluate(central_caller('units.yml'), {f'/repos/{SLUG}/contents/meta/runtime.yml': 'requires_ansible: ">=2.9"'})
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_core_versions']['status'], 'pass')
        self.assertEqual(checks['minimum_core_version']['status'], 'fail')
        self.assertEqual(report['minimum_core_version'], '2.16')
        self.assertIn('/blob/head/meta/runtime.yml', checks['minimum_core_version']['sources'][0]['url'])

    def test_core_floor_applies_to_powershell_and_supports_a_configurable_floor(self):
        files = {f'/repos/{SLUG}/contents/meta/runtime.yml': 'requires_ansible: ">=2.18"'}
        checks, _, _ = evaluate(files=files, policy={'powershell_repositories': [SLUG], 'minimum_core_version': '2.20'})
        self.assertEqual(checks['minimum_core_version']['status'], 'fail')
        self.assertEqual(checks['sonarcloud']['status'], 'not_applicable')
        checks, _, _ = evaluate(files=files, policy={'minimum_core_version': '2.18'})
        self.assertEqual(checks['minimum_core_version']['status'], 'pass')

    def test_missing_core_declaration_fails_but_unreadable_or_dynamic_metadata_is_unverified(self):
        path = f'/repos/{SLUG}/contents/meta/runtime.yml'
        checks, _, _ = evaluate()
        self.assertEqual(checks['minimum_core_version']['status'], 'fail')
        for content in (APIError(403, 'Unavailable'), 'requires_ansible: [invalid', 'requires_ansible: "${{ inputs.core }}"'):
            checks, _, _ = evaluate(files={path: content})
            self.assertEqual(checks['minimum_core_version']['status'], 'unknown')
            self.assertNotIn('example', checks['minimum_core_version']['remediation_plan'])

    def test_core_floor_policy_requires_a_numeric_version_string(self):
        for value in (2.16, '>=2.16', '', None, 'invalid'):
            with self.assertRaises(ValueError):
                validate_policy({'minimum_core_version': value})

    def test_an_unpinned_extra_central_call_is_not_hidden_by_a_pinned_counterpart(self):
        root = central_caller('units.yml') + f'  alternate:\n    uses: {CENTRAL}/.github/workflows/units.yml@main\n'
        checks, _, _ = evaluate(root)
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_core_versions']['status'], 'pass')
        self.assertEqual(checks['workflow_pins']['status'], 'fail')
        self.assertIn('units.yml@main', checks['workflow_pins']['observed'])
        self.assertEqual(len(checks['workflow_pins']['sources']), 2)

    def test_full_sha_pins_pass_but_incomplete_discovery_is_unverified(self):
        checks, _, _ = evaluate(central_caller('units.yml'))
        self.assertEqual(checks['workflow_pins']['status'], 'pass')
        checks, _, _ = evaluate(central_caller('units.yml'), tree=APIError(403, 'Unavailable'))
        self.assertEqual(checks['workflow_pins']['status'], 'unknown')


class CodeownersTests(unittest.TestCase):
    def test_default_rule_naming_the_team_passes_in_any_supported_location(self):
        for path, text in (('.github/CODEOWNERS', '* @ansible-collections/eco-ansible-content\n'),
                           ('CODEOWNERS', '# Owners\n*   @someone @ansible-collections/eco-ansible-content @other\r\n/docs/ @writers\n'),
                           ('docs/CODEOWNERS', '*\t@ansible-collections/eco-ansible-content # team\n')):
            checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/{path}': text})
            self.assertEqual(checks['codeowners']['status'], 'pass', path)
            self.assertEqual(checks['codeowners']['standard'], 'S5')
            self.assertIn(path, checks['codeowners']['observed'])
            self.assertIn(f'/blob/head/{path}', checks['codeowners']['sources'][0]['url'])

    def test_missing_file_or_default_rule_fails(self):
        checks, _, _ = evaluate()
        self.assertEqual(checks['codeowners']['status'], 'fail')
        self.assertIn('No CODEOWNERS file', checks['codeowners']['observed'])
        self.assertEqual(checks['codeowners']['remediation_plan']['example']['content'], '* @ansible-collections/eco-ansible-content\n')
        team = '@ansible-collections/eco-ansible-content'
        for text in ('* @someone\n', f'/plugins/ {team}\n', f'# * {team}\n', f' * {team}\n', f'*{team}\n', f'*\n{team}\n',
                     '* @eco-ansible-content\n', '* @other-org/eco-ansible-content\n', f'* {team}-bots\n', f'* {team}2 @someone\n'):
            checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/.github/CODEOWNERS': text})
            self.assertEqual(checks['codeowners']['status'], 'fail', text)
            self.assertIn('no default (*) rule', checks['codeowners']['observed'])

    def test_only_the_file_github_uses_counts(self):
        files = {f'/repos/{SLUG}/contents/.github/CODEOWNERS': '* @someone\n',
                 f'/repos/{SLUG}/contents/CODEOWNERS': '* @ansible-collections/eco-ansible-content\n'}
        checks, _, _ = evaluate(files=files)
        self.assertEqual(checks['codeowners']['status'], 'fail')
        self.assertIn('.github/CODEOWNERS', checks['codeowners']['observed'])

    def test_unreadable_codeowners_is_unverified(self):
        files = {f'/repos/{SLUG}/contents/.github/CODEOWNERS': APIError(403, 'Denied'),
                 f'/repos/{SLUG}/contents/CODEOWNERS': '* @ansible-collections/eco-ansible-content\n'}
        checks, _, _ = evaluate(files=files)
        self.assertEqual(checks['codeowners']['status'], 'unknown')
        self.assertNotIn('example', checks['codeowners']['remediation_plan'])
        # Without a complete tree, files are still read directly in GitHub's order.
        checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/docs/CODEOWNERS': '* @ansible-collections/eco-ansible-content\n'}, tree=APIError(403, 'Denied'))
        self.assertEqual(checks['codeowners']['status'], 'pass')

    def test_required_for_team_owned_tiers_and_not_applicable_in_tier_3(self):
        for policy in ({'powershell_repositories': [SLUG]}, {'validated_content_repositories': [SLUG]}):
            checks, _, _ = evaluate(policy=policy)
            self.assertEqual((checks['codeowners']['level'], checks['codeowners']['status']), ('required', 'fail'))
        checks, _, _ = evaluate(policy={'other_team_repositories': [SLUG]})
        self.assertEqual((checks['codeowners']['level'], checks['codeowners']['status']), ('not_applicable', 'not_applicable'))
        self.assertIn('team-owned', checks['codeowners']['observed'])
        self.assertNotIn('remediation_plan', checks['codeowners'])


PARTNER = "ansible-collections/partner-certification-checker"
PARTNER_FILES = {f"/repos/{PARTNER}": {"private": False},
                 f"/repos/{PARTNER}/contents/.github/workflows/certification-reusable.yml": "on: {workflow_call: {}}\njobs: {check: {steps: [{run: echo ok}]}}"}
SUPPORT_FILES = {f"/repos/{SLUG}/contents/.github/dependabot.yml": "updates: [{package-ecosystem: github-actions}]",
                 f"/repos/{SLUG}/contents/meta/runtime.yml": 'requires_ansible: ">=2.16.0"', **CODEOWNERS_FILES}
OTHER_TEAM = {"other_team_repositories": [SLUG]}


class TierTests(unittest.TestCase):
    def test_checks_carry_standard_ids_levels_and_report_carries_tier(self):
        checks, report, _ = evaluate()
        self.assertEqual({key: check['standard'] for key, check in checks.items()}, {
            'certification': 'S1', 'unit_tests': 'S1', 'unit_core_versions': 'S1', 'changelog': 'S1', 'docs_lint': 'S1',
            'sonarcloud': 'S1', 'workflow_pins': 'S1', 'integration_tests': 'S2', 'dependabot': 'S3', 'minimum_core_version': 'S4', 'codeowners': 'S5'})
        self.assertTrue(all(check['level'] == 'required' for check in checks.values()))
        self.assertEqual((report['tier'], report['collection_kind'], report['owned'], report['profile']), (1, 'python', True, 'standard'))
        self.assertEqual(report['tier_label'], 'Tier 1 · Python collection')

    def test_tier_assignment_from_explicit_lists(self):
        for policy, expected in (({'powershell_repositories': [SLUG]}, (2, 'powershell', True)),
                                 ({'validated_content_repositories': [SLUG.upper()]}, (2, 'validated_content', True)),
                                 (OTHER_TEAM, (3, 'other_team', False))):
            _, report, _ = evaluate(policy=policy)
            self.assertEqual((report['tier'], report['collection_kind'], report['owned']), expected)

    def test_a_repository_can_only_be_in_one_tier_list(self):
        for first, second in (('powershell_repositories', 'validated_content_repositories'),
                              ('validated_content_repositories', 'other_team_repositories'),
                              ('powershell_repositories', 'other_team_repositories')):
            with self.assertRaises(ValueError):
                validate_policy({first: [SLUG], second: [SLUG.upper()]})
        for key in ('validated_content_repositories', 'other_team_repositories'):
            with self.assertRaises(ValueError):
                validate_policy({key: ['invalid']})
        validate_policy({'powershell_repositories': ['a/b'], 'validated_content_repositories': ['c/d'], 'other_team_repositories': ['e/f']})

    def test_tier_1_still_requires_every_shared_caller(self):
        root = f"""jobs:
  certification:
    uses: {PARTNER}/.github/workflows/certification-reusable.yml@v6
  units:
    steps: [{{run: make units}}]
"""
        checks, report, _ = evaluate(root, PARTNER_FILES)
        self.assertEqual(checks['certification']['status'], 'fail')
        self.assertEqual(checks['unit_tests']['status'], 'fail')
        self.assertEqual(report['state'], 'non_compliant')

    def test_validated_content_is_tier_2_exempt_from_units_and_sonarcloud(self):
        root = central_caller('certification.yml', 'changelog.yml', 'docs-lint.yml') + '  integration:\n    steps: [{run: make integration}]\n'
        checks, report, _ = evaluate(root, {**central_files(), **SUPPORT_FILES}, {'validated_content_repositories': [SLUG]})
        self.assertEqual(report['state'], 'compliant')
        for key in ('unit_tests', 'unit_core_versions', 'sonarcloud'):
            self.assertEqual(checks[key]['status'], 'not_applicable')
            self.assertEqual(checks[key]['level'], 'not_applicable')
            self.assertIn('validated content', checks[key]['observed'])
        checks, report, _ = evaluate(central_caller('certification.yml'), {**central_files(), **SUPPORT_FILES}, {'validated_content_repositories': [SLUG]})
        self.assertEqual(checks['changelog']['status'], 'fail')
        self.assertEqual(checks['docs_lint']['status'], 'fail')

    def test_tier_3_accepts_the_partner_checker_and_local_unit_tests(self):
        root = f"""jobs:
  certification:
    uses: {PARTNER}/.github/workflows/certification-reusable.yml@v6
  units:
    steps: [{{run: make units}}]
  integration:
    steps: [{{run: ansible-test integration}}]
"""
        checks, report, _ = evaluate(root, {**PARTNER_FILES, **SUPPORT_FILES}, OTHER_TEAM)
        self.assertEqual(checks['certification']['status'], 'pass')
        self.assertIn('Partner certification checker', checks['certification']['observed'])
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_core_versions']['status'], 'not_applicable')
        self.assertEqual(checks['workflow_pins']['status'], 'not_applicable')
        for key in ('changelog', 'docs_lint', 'sonarcloud'):
            self.assertEqual(checks[key]['status'], 'recommended')
            self.assertEqual(checks[key]['level'], 'recommended')
            self.assertTrue(checks[key]['remediation_plan']['summary'].startswith('Recommended'))
            self.assertIn('@' + 'a' * 40, checks[key]['remediation_plan']['example']['content'])
        self.assertEqual(report['state'], 'compliant')

    def test_tier_3_accepts_ansible_test_units_and_shared_callers(self):
        nox = """jobs:
  unit:
    strategy: {matrix: {ansible: ['2.18', '2.20']}}
    steps:
      - uses: ansible-community/antsibull-nox@stable-1
        with: {sessions: 'ansible-test-units-${{ matrix.ansible }}'}
"""
        for root in ("jobs: {test: {steps: [{run: ansible-test units --docker}]}}", unit_workflow(), nox, central_caller('certification.yml', 'units.yml')):
            checks, _, _ = evaluate(root, central_files(), OTHER_TEAM)
            self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(evaluate(nox)[0]['unit_tests']['status'], 'fail')
        lint = "jobs: {lint: {steps: [{uses: ansible-community/antsibull-nox@stable-1, with: {sessions: ansible-lint}}]}}"
        self.assertEqual(evaluate(lint, policy=OTHER_TEAM)[0]['unit_tests']['status'], 'fail')

    def test_recommended_rows_do_not_call_the_shared_workflow_required(self):
        checks, _, _ = evaluate(policy=OTHER_TEAM)
        self.assertIn('Missing shared workflow: changelog.yml', checks['changelog']['observed'])
        self.assertNotIn('required', checks['changelog']['observed'].split('.', 1)[1])
        self.assertIn('Missing required shared workflow: changelog.yml', evaluate()[0]['changelog']['observed'])

    def test_tier_3_accepts_a_workflow_named_for_unit_tests(self):
        body = "jobs: {test: {steps: [{run: tox}]}}"
        for path, text in (('.github/workflows/units.yml', body), ('.github/workflows/unit-tests.yaml', body),
                           ('.github/workflows/ci.yml', 'name: Unit Tests\n' + body), ('.github/workflows/ci.yml', 'name: UnitTests\n' + body)):
            checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/{path}': text}, policy=OTHER_TEAM)
            self.assertEqual(checks['unit_tests']['status'], 'pass', path)
        for path, text in (('.github/workflows/community.yml', body), ('.github/workflows/ci.yml', 'name: Opportunity\n' + body),
                           ('.github/workflows/units.yml', 'jobs: {test: {if: false, steps: [{run: tox}]}}')):
            checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/{path}': text}, policy=OTHER_TEAM)
            self.assertEqual(checks['unit_tests']['status'], 'fail', path)
        # Workflow names are not unit-test evidence outside tier 3.
        checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/.github/workflows/units.yml': body})
        self.assertEqual(checks['unit_tests']['status'], 'fail')

    def test_tier_3_missing_certification_and_units_fail_with_all_accepted_options(self):
        checks, report, _ = evaluate(policy=OTHER_TEAM)
        self.assertEqual(report['state'], 'non_compliant')
        for key, phrase in (('certification', 'partner certification checker'), ('unit_tests', 'make units')):
            self.assertEqual(checks[key]['status'], 'fail')
            self.assertIn(phrase, checks[key]['observed'])
            self.assertIn(phrase, checks[key]['requirement'])
            steps = ' '.join(checks[key]['remediation_plan']['steps'])
            self.assertIn('Tier 3', steps)
            self.assertIn(phrase, steps)
            self.assertIn('easiest option', checks[key]['remediation_plan']['summary'])
        # S2, S3 and S4 are untiered and remain required.
        for key in ('integration_tests', 'dependabot', 'minimum_core_version'):
            self.assertEqual(checks[key]['status'], 'fail')
            self.assertEqual(checks[key]['level'], 'required')

    def test_tier_3_shared_callers_must_still_be_sha_pinned(self):
        root = central_caller('certification.yml', 'units.yml') + f'  changelog:\n    uses: {CENTRAL}/.github/workflows/changelog.yml@v1.0.0\n'
        checks, report, _ = evaluate(root, central_files(), OTHER_TEAM)
        self.assertEqual(checks['changelog']['status'], 'pass')
        self.assertEqual(checks['workflow_pins']['status'], 'fail')
        self.assertIn('changelog.yml@v1.0.0', checks['workflow_pins']['observed'])
        self.assertEqual(report['state'], 'non_compliant')

    def test_tier_3_recommended_checks_do_not_hide_unverified_required_checks(self):
        checks, report, _ = evaluate(tree=APIError(403, 'Denied'), policy=OTHER_TEAM)
        self.assertEqual(checks['certification']['status'], 'unknown')
        self.assertEqual(checks['docs_lint']['status'], 'recommended')
        self.assertEqual(checks['workflow_pins']['status'], 'unknown')

    def test_tier_3_azure_certification_and_units_are_accepted(self):
        pipeline = "steps: [{script: ansible-test units}, {script: ansible-test integration}]"
        checks, _, _ = evaluate(files={f'/repos/{SLUG}/contents/azure-pipelines.yml': pipeline}, policy=OTHER_TEAM, workflows=[])
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_tests']['evaluation_provider'], 'azure_pipelines')
        self.assertEqual(checks['unit_core_versions']['status'], 'not_applicable')


if __name__ == "__main__":
    unittest.main()
