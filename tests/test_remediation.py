import unittest

from scripts.compatibility import document
from scripts.remediation import STANDARDS_REPO, build_remediation, latest_standards_sha, standards_workflow_status
from unittest.mock import Mock

LATEST_SHA = "a" * 40


class RemediationTests(unittest.TestCase):
    repo = {"full_name": "example/collection", "default_branch": "trunk"}

    def plan(self, kind, status="fail", providers=None, policy=None, ref=LATEST_SHA):
        return build_remediation(self.repo, {"id": kind, "title": "Unit tests", "status": status, "observed": "Matrix could not be resolved", "sources": [{"label": "Existing evidence", "url": "https://github.com/example/collection/blob/head/ci.yml"}]}, providers or [], policy or {}, "head", ref)

    def test_external_fixes_preserve_local_ci_instead_of_forcing_shared_adoption(self):
        policy = {'repository_tiers': {'example/collection': 3}}
        for kind in ('certification', 'unit_tests'):
            plan = self.plan(kind, policy=policy)
            self.assertIn('optional for Tier 3', plan['summary'])
            self.assertNotIn('example', plan)
            self.assertTrue(any('preserve' in step.lower() for step in plan['steps']))
            self.assertTrue(all('collections-standards/' in source['url'] for source in plan['references']))

    def test_recommendations_are_optional_and_exempt_checks_get_no_fix(self):
        check = {'id':'docs_lint', 'title':'Documentation lint', 'status':'fail', 'observed':'Missing', 'level':'recommended'}
        plan = build_remediation(self.repo, check, [], {'repository_tiers': {'example/collection': 3}}, 'head', LATEST_SHA)
        self.assertIn('Optional improvement', plan['summary'])
        self.assertIn('@' + LATEST_SHA, plan['example']['content'])
        self.assertIsNone(build_remediation(self.repo, {**check, 'level':'not_applicable'}, [], {}, 'head', LATEST_SHA))
        self.assertIsNone(build_remediation(self.repo, {**check, 'level':'informational'}, [], {}, 'head', LATEST_SHA))

    def test_external_unknown_evidence_does_not_generate_a_speculative_migration(self):
        plan = self.plan('unit_tests', status='unknown', policy={'repository_tiers': {'example/collection': 3}})
        self.assertNotIn('example', plan)
        self.assertTrue(any('do not replace working CI' in step for step in plan['steps']))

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
        for kind in ('certification', 'unit_tests', 'unit_core_versions', 'changelog', 'docs_lint', 'sonarcloud', 'dependabot', 'integration_tests', 'minimum_core_version', 'workflow_pins'):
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

    def test_docs_and_sonar_examples_use_the_matching_sha_pinned_target_and_triggers(self):
        for kind, workflow in (('docs_lint', 'docs-lint'), ('sonarcloud', 'sonarcloud')):
            plan = self.plan(kind)
            data = document(plan['example']['content'])
            self.assertEqual(data['jobs'][workflow]['uses'], f'{STANDARDS_REPO}/.github/workflows/{workflow}.yml@{LATEST_SHA}')
            self.assertNotIn('@main', str(plan))
            if kind == 'sonarcloud':
                self.assertEqual(data['on']['workflow_run']['workflows'], ['Units'])
                self.assertEqual(data['on']['workflow_run']['types'], ['completed'])
                self.assertIn('SONAR_TOKEN', data['jobs'][workflow]['secrets'])
                self.assertEqual(data['permissions']['actions'], 'read')
            elif kind == 'docs_lint':
                self.assertIn('push', data['on'])
                self.assertIn('pull_request', data['on'])
                self.assertIn('schedule', data['on'])

    def test_non_reusable_and_unverified_targets_never_get_invalid_copyable_callers(self):
        check = {'id': 'docs_lint', 'title': 'Documentation lint', 'status': 'unknown', 'observed': 'Central blocker'}
        plan = build_remediation(self.repo, check, [], {}, 'head', LATEST_SHA, 'not_reusable')
        self.assertNotIn('example', plan)
        self.assertIn('workflow_call', ' '.join(plan['steps']))
        self.assertIn(f'/blob/{LATEST_SHA}/.github/workflows/docs-lint.yml', plan['references'][0]['url'])
        check['status'] = 'fail'
        plan = build_remediation(self.repo, check, [], {}, 'head', LATEST_SHA, 'unavailable')
        self.assertNotIn('example', plan)

    def test_target_reusability_is_read_once_at_the_resolved_hash(self):
        import base64
        api = Mock(compatibility_cache={})
        api.data.return_value = {'type': 'file', 'encoding': 'base64', 'content': base64.b64encode(b'on: workflow_call\njobs: {lint: {steps: []}}').decode()}
        for _ in range(2):
            self.assertEqual(standards_workflow_status(api, LATEST_SHA, 'docs-lint.yml'), 'reusable')
        api.data.assert_called_once_with(f'/repos/{STANDARDS_REPO}/contents/.github/workflows/docs-lint.yml', {'ref': LATEST_SHA})

    def test_incomplete_cached_reads_and_malformed_responses_do_not_crash_target_checks(self):
        key = (STANDARDS_REPO, '.github/workflows/docs-lint.yml', LATEST_SHA)
        for value in ({'type': 'file', 'encoding': 'base64', 'content': None},
                      {'type': 'file', 'encoding': 'base64', 'content': 'bad', 'size': 'invalid'},
                      RuntimeError('Unavailable')):
            api = Mock(compatibility_cache={key: None})
            api.data.side_effect = [value]
            self.assertEqual(standards_workflow_status(api, LATEST_SHA, 'docs-lint.yml'), 'unavailable')

    def test_core_floor_fix_preserves_metadata_and_uses_the_configured_floor(self):
        plan = self.plan('minimum_core_version', policy={'minimum_core_version': '2.18'})
        self.assertEqual(plan['file'], 'meta/runtime.yml')
        self.assertEqual(document(plan['example']['content'])['requires_ansible'], '>=2.18.0')
        self.assertIn('preserve its other settings', ' '.join(plan['steps']))
        plan = self.plan('minimum_core_version', status='unknown')
        self.assertIn('meta/runtime.yml', ' '.join(plan['steps']))
        self.assertNotIn('example', plan)

    def test_pin_fixes_preserve_caller_wiring_and_do_not_supply_unverified_yaml(self):
        plan = self.plan('workflow_pins')
        self.assertIn('@' + LATEST_SHA, ' '.join(plan['steps']))
        self.assertIn('preserve its workflow path, triggers, permissions, inputs, and secret forwarding', ' '.join(plan['steps']))
        self.assertNotIn('example', plan)
        plan = self.plan('workflow_pins', ref=None)
        self.assertIn('could not be resolved', ' '.join(plan['steps']))
        self.assertNotIn('@main', str(plan))


if __name__ == "__main__":
    unittest.main()
