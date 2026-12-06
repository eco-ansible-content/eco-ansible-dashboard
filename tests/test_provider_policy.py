"""Provider routing and policy regression tests, using reachable CI fixtures."""
import json
import unittest
from pathlib import Path

from scripts.compliance import validate_policy
from tests.test_compliance import CENTRAL_SHA, ROOT, SLUG, central_caller, evaluate, unit_workflow


from scripts.collect_status import load_config

POLICY = load_config(Path(__file__).parents[1] / "config/repos.json")["compliance"]


def azure_files(pipeline, extra=None, github=False):
    files = {f"/repos/{SLUG}/contents/azure-pipelines.yml": pipeline, **(extra or {})}
    paths = ["azure-pipelines.yml", *(key.split("/contents/")[1] for key in extra or {})]
    if github:
        paths.append(ROOT)
    tree = {"tree": [{"path": path, "type": "blob"} for path in paths]}
    return files, tree


def azure_evaluate(pipeline, root="jobs: {}", extra=None, policy=None, github=False):
    files, tree = azure_files(pipeline, extra, github)
    return evaluate(root, files, policy or POLICY, workflows=[], tree=tree)


def matrix_job(versions, command="ansible-test units", name="tests"):
    rows = "\n".join(f"      core_{str(i)}: {{ANSIBLE_CORE_VERSION: '{v}'}}" for i, v in enumerate(versions))
    return f"jobs:\n- job: {name}\n  strategy:\n    matrix:\n{rows}\n  steps:\n  - bash: {command}\n"


class ProviderPolicyTests(unittest.TestCase):
    def test_validated_tier_exempts_units_and_sonar_in_azure_without_changing_other_checks(self):
        checks, report, _ = azure_evaluate('steps: [{bash: ansible-test integration}]', policy={**POLICY, 'repository_tiers': {SLUG: 2}})
        self.assertEqual(report['tier'], 2)
        for key in ('unit_tests', 'unit_core_versions', 'sonarcloud'):
            self.assertEqual(checks[key]['status'], 'not_applicable')
            self.assertNotIn('remediation_plan', checks[key])
        self.assertEqual(checks['integration_tests']['status'], 'pass')
        self.assertEqual(checks['certification']['status'], 'fail')

    def test_external_azure_units_do_not_require_central_matrix_or_github_callers(self):
        checks, _, _ = azure_evaluate(matrix_job(['2.18']), policy={**POLICY, 'repository_tiers': {SLUG: 3}})
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_core_versions']['status'], 'not_applicable')
        self.assertEqual(checks['unit_core_versions']['missing_versions'], [])

    def test_external_azure_certification_accepts_import_validation_without_shared_matrix(self):
        checks, _, _ = azure_evaluate('steps: [{bash: python -m galaxy_importer collection.tar.gz}]', policy={**POLICY, 'repository_tiers': {SLUG: 3}})
        self.assertEqual(checks['certification']['status'], 'pass')
        self.assertEqual(checks['certification']['required_versions'], [])

    def test_external_mixed_ci_uses_local_github_evidence_unless_explicitly_overridden(self):
        policy = {**POLICY, 'repository_tiers': {SLUG: 3}}
        checks, _, _ = azure_evaluate('steps: [{bash: ansible-test integration}]', root=unit_workflow(), github=True, policy=policy)
        self.assertEqual(checks['unit_tests']['status'], 'pass')
        self.assertEqual(checks['unit_tests']['evaluation_provider'], 'github_actions')
        checks, _, _ = azure_evaluate('steps: [{bash: ansible-test integration}]', root=unit_workflow(), github=True,
                                     policy={**policy, 'check_providers': {SLUG: {'unit_tests': 'azure_pipelines'}}})
        self.assertEqual(checks['unit_tests']['status'], 'fail')
        self.assertEqual(checks['unit_tests']['evaluation_provider'], 'azure_pipelines')
        self.assertNotIn('shared caller below', str(checks['unit_tests']['remediation_plan']))

    def test_azure_unit_matrix_reports_exact_missing_series_and_azure_fix(self):
        checks, report, _ = azure_evaluate(matrix_job(["stable-2.18", "2.20.1", "milestone"]))
        check = checks["unit_core_versions"]
        self.assertEqual(checks["unit_tests"]["status"], "pass")
        self.assertEqual(check["status"], "fail")
        self.assertEqual(check["detected_versions"], ["2.18", "2.20", "milestone"])
        self.assertEqual(check["missing_versions"], ["2.16", "2.19", "2.21", "2.22", "devel"])
        self.assertEqual(report["missing_versions"], check["missing_versions"])
        plan = check["remediation_plan"]
        self.assertIn("azure-pipelines.yml", plan["file"])
        self.assertIn("missing: 2.16, 2.19, 2.21, 2.22, devel", " ".join(plan["steps"]))
        self.assertNotIn("/.github/workflows/", str(plan))
        self.assertEqual(checks["workflow_pins"]["status"], "not_applicable")
        self.assertEqual(checks["dependabot"]["status"], "not_applicable")

    def test_complete_azure_matrix_passes_without_central_callers(self):
        checks, _, _ = azure_evaluate(matrix_job(POLICY["azure_pipelines"]["unit_core_versions"]))
        self.assertEqual(checks["unit_core_versions"]["status"], "pass")
        self.assertEqual(checks["unit_core_versions"]["missing_versions"], [])

    def test_integration_matrix_never_satisfies_unit_coverage(self):
        pipeline = matrix_job(POLICY["azure_pipelines"]["unit_core_versions"], "ansible-test integration")
        checks, _, _ = azure_evaluate(pipeline)
        self.assertEqual(checks["integration_tests"]["status"], "pass")
        self.assertEqual(checks["unit_core_versions"]["detected_versions"], [])
        self.assertEqual(checks["unit_core_versions"]["status"], "fail")

    def test_unresolved_versions_or_external_templates_are_not_missing(self):
        for pipeline in (matrix_job(["$(runtime_version)"]),
                         "jobs: [{template: tests.yml@external}]", "jobs: [{strategy: {matrix: '$[ dependencies.setup.outputs ]'}, steps: [{bash: ansible-test units}]}]"):
            checks, _, _ = azure_evaluate(pipeline)
            self.assertEqual(checks["unit_core_versions"]["status"], "unknown")
            self.assertNotIn("example", checks["unit_core_versions"]["remediation_plan"])

    def test_github_matrix_cannot_fill_missing_azure_versions(self):
        checks, _, _ = azure_evaluate(matrix_job(["2.18"]), root=unit_workflow(), github=True)
        self.assertEqual(checks["unit_core_versions"]["evaluation_provider"], "azure_pipelines")
        self.assertIn("2.20", checks["unit_core_versions"]["missing_versions"])

    def test_mixed_ci_assigns_each_check_from_its_own_evidence(self):
        root = central_caller("certification.yml", "changelog.yml")
        pipeline = matrix_job(POLICY["azure_pipelines"]["unit_core_versions"])
        pipeline += "- job: docs\n  steps:\n  - bash: antsibull-docs lint-collection-docs . --plugin-docs\n- job: integration\n  steps:\n  - bash: make integration\n"
        checks, _, _ = azure_evaluate(pipeline, root=root, github=True)
        for standard in ("certification", "changelog"):
            self.assertEqual(checks[standard]["status"], "pass")
            self.assertEqual(checks[standard]["evaluation_provider"], "github_actions")
        for standard in ("unit_tests", "unit_core_versions", "docs_lint", "integration_tests"):
            self.assertEqual(checks[standard]["status"], "pass", standard)
            self.assertEqual(checks[standard]["evaluation_provider"], "azure_pipelines")
        self.assertEqual(checks["workflow_pins"]["status"], "pass")
        self.assertEqual(checks["dependabot"]["status"], "fail")

    def test_positive_github_central_call_survives_unresolved_azure(self):
        checks, _, _ = azure_evaluate("jobs: [{template: missing.yml}]", root=central_caller("units.yml"), github=True)
        self.assertEqual(checks["unit_core_versions"]["status"], "pass")
        self.assertEqual(checks["unit_core_versions"]["evaluation_provider"], "github_actions")

    def test_absent_check_in_mixed_ci_offers_both_routes_without_guessing_owner(self):
        checks, _, _ = azure_evaluate("steps: [{bash: make integration}]", github=True)
        check = checks["docs_lint"]
        self.assertEqual(check["status"], "fail")
        self.assertEqual(check["evaluation_provider"], "mixed")
        text = " ".join(check["remediation_plan"]["steps"])
        self.assertIn("GitHub Actions option", text)
        self.assertIn("Azure Pipelines option", text)
        self.assertIn("antsibull-docs lint-collection-docs", text)

    def test_explicit_ownership_override_is_per_check(self):
        policy = {**POLICY, "check_providers": {SLUG: {"docs_lint": "azure_pipelines", "unit_core_versions": "github_actions"}}}
        checks, _, _ = azure_evaluate(matrix_job(["2.18"]), root=central_caller("units.yml"), github=True, policy=policy)
        self.assertEqual(checks["docs_lint"]["evaluation_provider"], "azure_pipelines")
        self.assertNotIn("/.github/workflows/", str(checks["docs_lint"]["remediation_plan"]))
        self.assertEqual(checks["unit_core_versions"]["status"], "pass")
        checks, _, _ = azure_evaluate("steps: [{bash: make integration}]", github=True,
            policy={**POLICY, "check_providers": {SLUG: {"integration_tests": "github_actions"}}})
        self.assertEqual(checks["integration_tests"]["status"], "fail")

    def test_incomplete_azure_policy_does_not_approve_partial_certification(self):
        settings = {**POLICY["azure_pipelines"], "certification_core_versions": []}
        pipeline = matrix_job(POLICY["azure_pipelines"]["sanity_core_versions"], "ansible-test sanity")
        checks, _, _ = azure_evaluate(pipeline, policy={**POLICY, "azure_pipelines": settings})
        self.assertEqual(checks["certification"]["status"], "unknown")

    def test_azure_docs_require_executable_plugin_documentation_lint(self):
        for command, expected in (("antsibull-docs lint-collection-docs . --plugin-docs", "pass"),
                                  ("antsibull-docs lint-collection-docs .", "fail"),
                                  ("echo antsibull-docs lint-collection-docs . --plugin-docs", "fail")):
            checks, _, _ = azure_evaluate("steps: [{bash: '" + command + "'}]")
            self.assertEqual(checks["docs_lint"]["status"], expected)

    def test_certification_requires_components_and_sanity_versions_not_job_name(self):
        checks, _, _ = azure_evaluate(matrix_job(["2.20"], "ansible-test sanity", name="certification"))
        check = checks["certification"]
        self.assertEqual(check["status"], "fail")
        self.assertIn("collection import validation", check["missing_components"])
        self.assertIn("2.16", check["missing_versions"])
        self.assertIn("collection import validation", " ".join(check["remediation_plan"]["steps"]))

    def test_complete_azure_certification_and_powershell_exemptions(self):
        core = POLICY["azure_pipelines"]
        pipeline = matrix_job(core["certification_core_versions"] + core["sanity_core_versions"], "ansible-test sanity")
        pipeline += "- job: build_import_lint\n  steps:\n  - bash: |\n      ansible-galaxy collection build\n      python -m galaxy_importer built.tar.gz\n      ansible-lint\n"
        checks, _, _ = azure_evaluate(pipeline, policy={**POLICY, "powershell_repositories": [SLUG]})
        self.assertEqual(checks["certification"]["status"], "pass")
        for standard in ("unit_tests", "unit_core_versions", "sonarcloud"):
            self.assertEqual(checks[standard]["status"], "not_applicable")

    def test_certification_respects_declared_support_floor(self):
        core = POLICY["azure_pipelines"]
        versions = [v for v in core["certification_core_versions"] + core["sanity_core_versions"] if v != "2.16"]
        pipeline = matrix_job(versions, "ansible-test sanity")
        checks, _, _ = azure_evaluate(pipeline, extra={f"/repos/{SLUG}/contents/meta/runtime.yml": 'requires_ansible: ">=2.18.0"'})
        self.assertNotIn("2.16", checks["certification"]["required_versions"])

    def test_sonar_tasks_must_be_enabled_and_in_the_same_job(self):
        pipeline = "jobs:\n- job: analysis\n  steps:\n  - task: SonarCloudPrepare@4\n  - task: SonarCloudAnalyze@4\n  - task: SonarCloudPublish@4\n"
        checks, _, _ = azure_evaluate(pipeline)
        self.assertEqual(checks["sonarcloud"]["status"], "pass")
        for invalid in (pipeline.replace("  - task: SonarCloudAnalyze@4", "  - task: SonarCloudAnalyze@4\n    enabled: false"),
                        pipeline.replace("  - task: SonarCloudPublish@4", "- job: other\n  steps:\n  - task: SonarCloudPublish@4")):
            checks, _, _ = azure_evaluate(invalid)
            self.assertEqual(checks["sonarcloud"]["status"], "fail")

    def test_unpinned_github_call_in_mixed_ci_still_fails_pin_check(self):
        checks, _, _ = azure_evaluate("steps: [{bash: make integration}]", root=central_caller("certification.yml", ref="main"), github=True)
        self.assertEqual(checks["workflow_pins"]["status"], "fail")

    def test_custom_root_is_read_and_missing_declared_root_is_unknown(self):
        policy = {**POLICY, "azure_pipeline_paths": {SLUG: ["ci/custom.yml"]}, "check_providers": {SLUG: {"unit_tests": "azure_pipelines"}}}
        checks, report, _ = azure_evaluate("jobs: []", extra={f"/repos/{SLUG}/contents/ci/custom.yml": "steps: [{bash: make units}]"}, policy=policy)
        self.assertEqual(checks["unit_tests"]["status"], "pass")
        checks, _, _ = azure_evaluate("jobs: []", policy=policy)
        self.assertEqual(checks["unit_tests"]["status"], "unknown")

    def test_bad_policy_cannot_enable_false_compliance(self):
        for policy in ({"azure_pipelines": {"unit_core_versions": ["milestone"]}},
                       {"check_providers": {SLUG: {"docs_lint": "Azure"}}},
                       {"azure_pipeline_paths": {SLUG: ["../secret.yml"]}},
                       {"azure_pipeline_paths": {SLUG: ["https://host/private.yml"]}}):
            with self.assertRaises(ValueError):
                validate_policy(policy)
        validate_policy(POLICY)


if __name__ == "__main__":
    unittest.main()
