import unittest

from scripts.compatibility import document
from scripts.remediation import DEFAULT_STANDARDS_REF, build_remediation


class RemediationTests(unittest.TestCase):
    repo = {"full_name": "example/collection", "default_branch": "trunk"}

    def plan(self, kind, status="fail", providers=None, missing=None, policy=None):
        return build_remediation(self.repo, {"id": kind, "title": "Unit tests", "status": status, "observed": "Matrix could not be resolved", "sources": [{"label": "Existing evidence", "url": "https://github.com/example/collection/blob/head/ci.yml"}]}, providers or [], missing or [], policy or {}, "head")

    def test_shared_fix_adapts_existing_filename_and_branch_and_follows_main(self):
        providers = [{"id": "github_actions", "sources": [{"label": ".github/workflows/certification_check.yaml"}]}]
        plan = self.plan("certification", providers=providers)
        self.assertEqual(plan["file"], ".github/workflows/certification_check.yaml")
        data = document(plan["example"]["content"])
        self.assertEqual(data["on"]["pull_request"]["branches"], ["trunk"])
        self.assertTrue(data["jobs"]["certification"]["uses"].endswith("@" + DEFAULT_STANDARDS_REF))
        self.assertTrue(any("preserve" in step.lower() for step in plan["steps"]))
        self.assertTrue(plan["references"][0]["url"].endswith("/examples/certification.yml"))

    def test_core_fix_names_only_actual_missing_versions(self):
        plan = self.plan("unit_core_versions", missing=["2.21", "2.22"])
        instruction = next(step for step in plan["steps"] if "matrix is missing" in step)
        self.assertIn("stable-2.21, stable-2.22", instruction)
        self.assertNotIn("stable-2.18", instruction)

    def test_unknown_evidence_gets_diagnosis_and_no_speculative_patch(self):
        plan = self.plan("unit_tests", status="unknown")
        self.assertNotIn("example", plan)
        self.assertIn("before adding or replacing", plan["summary"])
        self.assertTrue(any("does not establish that it is missing" in step for step in plan["steps"]))
        self.assertIn("collections-standards/blob/main/ci-standards-collection-developer.md", plan["references"][0]["url"])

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
        self.assertIn("collections-standards/blob/main/.github/dependabot.yml", plan["references"][0]["url"])

    def test_all_remediation_guidance_links_only_to_central_standards(self):
        prefix = 'https://github.com/eco-ansible-content/collections-standards/blob/main/'
        for kind in ('certification', 'unit_tests', 'unit_core_versions', 'changelog', 'dependabot', 'integration_tests'):
            for status in ('fail', 'unknown'):
                plan = self.plan(kind, status=status, missing=['2.22'])
                self.assertTrue(plan['references'])
                self.assertTrue(all(source['url'].startswith(prefix) for source in plan['references']))
                self.assertNotIn('microsoft.scvmm', str(plan))
                self.assertNotIn('microsoft.mecm', str(plan))
                self.assertTrue(any('snapshot collected after the merge' in step for step in plan['verification']))

    def test_passing_and_exempt_checks_have_no_fix(self):
        for status in ("pass", "not_applicable"):
            self.assertIsNone(self.plan("unit_tests", status=status))

    def test_all_shared_fix_examples_and_links_follow_main(self):
        for kind, workflow in (("certification", "certification"), ("unit_tests", "units"), ("unit_core_versions", "units"), ("changelog", "changelog")):
            plan = self.plan(kind, missing=["2.22"])
            content = plan["example"]["content"]
            self.assertIn(f"/.github/workflows/{workflow}.yml@main", content)
            self.assertIn("/blob/main/examples/", plan["references"][0]["url"])
            self.assertTrue(any("changes automatically" in step for step in plan["steps"]))
            self.assertFalse(any("full release SHA" in step for step in plan["steps"]))


if __name__ == "__main__":
    unittest.main()
