import unittest

from scripts.compatibility import document
from scripts.remediation import STANDARDS_REPO, build_remediation, latest_standards_sha
from unittest.mock import Mock

LATEST_SHA = "a" * 40


class RemediationTests(unittest.TestCase):
    repo = {"full_name": "example/collection", "default_branch": "trunk"}

    def plan(self, kind, status="fail", providers=None, policy=None, ref=LATEST_SHA):
        return build_remediation(self.repo, {"id": kind, "title": "Unit tests", "status": status, "observed": "Matrix could not be resolved", "sources": [{"label": "Existing evidence", "url": "https://github.com/example/collection/blob/head/ci.yml"}]}, providers or [], policy or {}, "head", ref)

    def test_shared_fix_adapts_existing_filename_and_branch_and_pins_latest_sha(self):
        providers = [{"id": "github_actions", "sources": [{"label": ".github/workflows/certification_check.yaml"}]}]
        plan = self.plan("certification", providers=providers)
        self.assertEqual(plan["file"], ".github/workflows/certification_check.yaml")
        data = document(plan["example"]["content"])
        self.assertEqual(data["on"]["pull_request"]["branches"], ["trunk"])
        self.assertTrue(data["jobs"]["certification"]["uses"].endswith("@" + LATEST_SHA))
        self.assertTrue(any("preserve" in step.lower() for step in plan["steps"]))
        self.assertTrue(plan["references"][0]["url"].endswith("/examples/certification.yml"))

    def test_core_fix_requires_shared_units_instead_of_editing_local_matrices(self):
        plan = self.plan("unit_core_versions")
        instruction = " ".join(plan["steps"])
        self.assertIn("Adding versions to a collection-managed matrix does not satisfy", instruction)
        self.assertNotIn("If retaining local tests", instruction)

    def test_unknown_evidence_gets_diagnosis_and_no_speculative_patch(self):
        plan = self.plan("unit_tests", status="unknown")
        self.assertNotIn("example", plan)
        self.assertIn("before adding or replacing", plan["summary"])
        self.assertTrue(any("does not establish that it is missing" in step for step in plan["steps"]))
        self.assertIn(f"collections-standards/blob/{LATEST_SHA}/ci-standards-collection-developer.md", plan["references"][0]["url"])

    def test_powershell_azure_integration_guidance_preserves_environment(self):
        providers = [{"id": "azure_pipelines", "sources": [{"label": ".azure-pipelines/azure-pipelines.yml"}]}]
        plan = self.plan("integration_tests", providers=providers, policy={"powershell_repositories": ["example/collection"]})
        self.assertIn(".azure-pipelines/azure-pipelines.yml", plan["file"])
        steps = " ".join(plan["steps"])
        self.assertIn("windows-integration", steps)
        self.assertIn("unreferenced script", steps)
        self.assertIn("Preserve its established runner labels", steps)
        self.assertNotIn("example", plan)

    def test_dependabot_fix_merges_ecosystems_and_links_central_standards(self):
        plan = self.plan("dependabot")
        data = document(plan["example"]["content"])
        self.assertEqual(data["updates"][0]["package-ecosystem"], "github-actions")
        self.assertTrue(any("preserve other ecosystems" in step for step in plan["steps"]))
        self.assertIn(f"collections-standards/blob/{LATEST_SHA}/.github/dependabot.yml", plan["references"][0]["url"])

    def test_all_remediation_guidance_links_only_to_central_standards(self):
        prefix = f'https://github.com/eco-ansible-content/collections-standards/blob/{LATEST_SHA}/'
        for kind in ('certification', 'unit_tests', 'unit_core_versions', 'changelog', 'dependabot', 'integration_tests'):
            for status in ('fail', 'unknown'):
                plan = self.plan(kind, status=status)
                self.assertTrue(plan['references'])
                self.assertTrue(all(source['url'].startswith(prefix) for source in plan['references']))
                self.assertNotIn('microsoft.scvmm', str(plan))
                self.assertNotIn('microsoft.mecm', str(plan))
                self.assertTrue(any('snapshot collected after the merge' in step for step in plan['verification']))

    def test_passing_and_exempt_checks_have_no_fix(self):
        for status in ("pass", "not_applicable"):
            self.assertIsNone(self.plan("unit_tests", status=status))

    def test_all_shared_fix_examples_and_links_use_the_resolved_latest_sha(self):
        for kind, workflow in (("certification", "certification"), ("unit_tests", "units"), ("unit_core_versions", "units"), ("changelog", "changelog")):
            plan = self.plan(kind)
            content = plan["example"]["content"]
            self.assertIn(f"/.github/workflows/{workflow}.yml@{LATEST_SHA}", content)
            self.assertIn(f"/blob/{LATEST_SHA}/examples/", plan["references"][0]["url"])
            self.assertTrue(any("latest collections-standards main commit" in step for step in plan["steps"]))
            self.assertNotIn("@main", str(plan))

    def test_no_example_with_unavailable_or_invalid_latest_sha(self):
        for ref in (None, "main", "26", "not-a-sha"):
            plan = self.plan("unit_tests", ref=ref)
            self.assertNotIn("example", plan)
            self.assertIn("could not be resolved", " ".join(plan["steps"]))
            self.assertNotIn("@main", str(plan))

    def test_latest_sha_resolves_once_per_api_instance_and_changes_on_next_run(self):
        for sha in ("a" * 40, "b" * 40):
            api = Mock(compatibility_cache={})
            api.data.side_effect = [{"private": False}, {"sha": sha}]
            self.assertEqual(latest_standards_sha(api), sha)
            self.assertEqual(latest_standards_sha(api), sha)
            self.assertEqual(api.data.call_count, 2)
            api.data.assert_called_with(f"/repos/{STANDARDS_REPO}/commits/main")

    def test_latest_sha_failure_is_cached_without_fallback(self):
        for value in ({"sha": "main"}, {"sha": "123"}, {"sha": None}, RuntimeError("Unavailable")):
            api = Mock(compatibility_cache={})
            api.data.side_effect = [{"private": False}, value]
            self.assertIsNone(latest_standards_sha(api))
            self.assertIsNone(latest_standards_sha(api))
            self.assertEqual(api.data.call_count, 2)

    def test_latest_sha_never_reads_a_nonpublic_repository(self):
        api = Mock(compatibility_cache={})
        api.data.return_value = {"private": True}
        self.assertIsNone(latest_standards_sha(api))
        self.assertEqual(api.data.call_count, 1)


if __name__ == "__main__":
    unittest.main()
