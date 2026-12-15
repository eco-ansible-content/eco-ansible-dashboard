import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from scripts.collect_status import APIError, GitHub, collect_integration, collect_repo, discover, load_config


def workflow(identifier, name="Tests", path=None):
    return {"id": identifier, "name": name, "path": path or f".github/workflows/{name}.yml",
            "state": "active", "html_url": "https://github.com/example/collection/actions"}


def run(identifier, conclusion="success", status="completed", started="2026-01-01T00:00:00Z", number=1):
    return {"id": number, "workflow_id": identifier, "status": status, "conclusion": conclusion,
            "run_started_at": started, "created_at": started, "html_url": f"https://github.com/example/collection/actions/runs/{number}",
            "name": "Tests"}


def repo(slug="example/collection", **overrides):
    return {"name": slug.split("/")[1], "full_name": slug,
            "html_url": f"https://github.com/{slug}", "private": False,
            "visibility": "public", "default_branch": "main", **overrides}


def integration_check(status="pass", sources=None):
    return {"id": "integration_tests", "title": "Integration tests", "status": status,
            "sources": sources if sources is not None else [
                {"url": "https://github.com/example/collection/blob/abc123/.github/workflows/integration.yml",
                 "label": "Configured integration test job", "provider": "github_actions"}]}


class IntegrationTests(unittest.TestCase):
    def collect(self, workflows, check, runs=None):
        api = GitHub()
        calls = []

        def data(path, params=None):
            calls.append((path, params))
            return {"workflow_runs": runs if runs is not None else []}
        api.data = Mock(side_effect=data)
        result = collect_integration(api, repo(), workflows, {"checks": [check],
                                                              "integration_modes": ["integration"]})
        return result, calls

    def test_latest_completed_run_of_the_evidence_workflow_is_recorded(self):
        workflows = [workflow(7, "Integration", ".github/workflows/integration.yml"), workflow(8, "Docs")]
        check = integration_check()
        runs = [run(7, "failure", started="2026-01-01T00:00:00Z", number=2),
                run(7, "success", started="2026-01-02T00:00:00Z", number=3),
                run(7, None, "in_progress", started="2026-01-03T00:00:00Z", number=4)]
        result, calls = self.collect(workflows, check, runs)
        self.assertTrue(result["configured"])
        self.assertEqual(result["provider"], "github_actions")
        self.assertEqual(result["workflows"], [".github/workflows/integration.yml"])
        self.assertEqual(result["last_run"]["conclusion"], "success")
        self.assertEqual(result["last_run"]["date"], "2026-01-02T00:00:00Z")
        self.assertEqual(result["last_run"]["workflow"], "Integration")
        self.assertEqual(result["last_run"]["url"], "https://github.com/example/collection/actions/runs/3")
        self.assertEqual(len(calls), 1)
        self.assertIn("/actions/workflows/7/runs", calls[0][0])
        self.assertEqual(calls[0][1]["branch"], "main")
        self.assertEqual(calls[0][1]["exclude_pull_requests"], "true")

    def test_evidence_pointing_at_a_composite_action_falls_back_to_workflow_names(self):
        workflows = [workflow(7, "Ansible Integration PR", ".github/workflows/ansible-integration-pr.yml"),
                     workflow(8, "Docs")]
        check = integration_check(sources=[
            {"url": "https://github.com/example/collection/blob/abc123/.github/actions/run-integration/action.yml",
             "label": "Configured integration test job", "provider": "github_actions"}])
        result, _ = self.collect(workflows, check, [run(7, started="2026-02-01T00:00:00Z")])
        self.assertEqual(result["workflows"], [".github/workflows/ansible-integration-pr.yml"])
        self.assertEqual(result["last_run"]["workflow"], "Ansible Integration PR")

    def test_azure_only_repositories_report_unknown_execution(self):
        check = integration_check(sources=[
            {"url": "https://github.com/example/collection/blob/abc123/.azure-pipelines/commands/windows.sh",
             "label": "Azure invocation resolved: ansible-test windows-integration",
             "provider": "azure_pipelines"}])
        result, calls = self.collect([workflow(1, "Certification")], check)
        self.assertEqual(result["provider"], "azure_pipelines")
        self.assertIsNone(result["last_run"])
        self.assertEqual(calls, [])

    def test_azure_and_github_evidence_is_mixed(self):
        workflows = [workflow(7, "Integration", ".github/workflows/integration.yml")]
        check = integration_check(sources=[
            {"url": "https://github.com/example/collection/blob/abc123/.github/workflows/integration.yml",
             "label": "Configured integration test job", "provider": "github_actions"},
            {"url": "https://github.com/example/collection/blob/abc123/.azure-pipelines/commands/windows.sh",
             "label": "Azure invocation resolved: ansible-test windows-integration",
             "provider": "azure_pipelines"}])
        result, _ = self.collect(workflows, check, [run(7)])
        self.assertEqual(result["provider"], "mixed")
        self.assertIsNotNone(result["last_run"])

    def test_unconfigured_and_unknown_checks_never_query_runs(self):
        for status in ("fail", "unknown"):
            with self.subTest(status=status):
                result, calls = self.collect([workflow(7, "Integration")], integration_check(status=status))
                self.assertIs(result["configured"], False if status == "fail" else None)
                self.assertEqual(calls, [])
                self.assertIsNone(result["last_run"])

    def test_configured_workflow_without_completed_runs_reports_no_runs(self):
        result, _ = self.collect([workflow(7, "Integration", ".github/workflows/integration.yml")],
                                    integration_check(), runs=[])
        self.assertIsNone(result["last_run"])
        self.assertTrue(result["no_runs"])

    def test_run_fetch_failures_are_reported_without_inventing_a_never_run_state(self):
        api = GitHub()
        api.data = Mock(side_effect=APIError(500, "GitHub API request failed"))
        errors = []
        result = collect_integration(api, repo(), [workflow(7, "Integration", ".github/workflows/integration.yml")],
                                     {"checks": [integration_check()]}, on_error=errors.append)
        self.assertIsNone(result["last_run"])
        self.assertNotIn("no_runs", result)
        self.assertEqual(len(errors), 1)
        self.assertIn("Integration runs:", errors[0])

    def test_disabled_workflow_history_is_treated_as_unknown_not_an_error(self):
        for status in (403, 404):
            with self.subTest(status=status):
                api = GitHub()
                api.data = Mock(side_effect=APIError(status, "Not available"))
                errors = []
                result = collect_integration(api, repo(),
                                             [workflow(7, "Integration", ".github/workflows/integration.yml")],
                                             {"checks": [integration_check()]}, on_error=errors.append)
                self.assertIsNone(result["last_run"])
                self.assertNotIn("no_runs", result)
                self.assertEqual(errors, [])

    def test_missing_report_or_check_leaves_everything_unknown(self):
        api = GitHub()
        self.assertEqual(collect_integration(api, repo(), [], None),
                         {"configured": None, "modes": [], "provider": None, "workflows": [], "last_run": None})
        self.assertEqual(collect_integration(api, repo(), [], {"checks": []})["configured"], None)

    def test_newest_run_wins_across_multiple_integration_workflows(self):
        workflows = [workflow(7, "Integration PR", ".github/workflows/integration-pr.yml"),
                     workflow(9, "Integration Weekly", ".github/workflows/integration-weekly.yml")]
        check = integration_check(sources=[
            {"url": "https://github.com/example/collection/blob/abc123/.github/workflows/integration-pr.yml",
             "label": "Configured integration test job", "provider": "github_actions"},
            {"url": "https://github.com/example/collection/blob/abc123/.github/workflows/integration-weekly.yml",
             "label": "Configured integration test job", "provider": "github_actions"}])
        runs_by_path = {"/repos/example/collection/actions/workflows/7/runs":
                        [run(7, started="2026-01-05T00:00:00Z", number=10)],
                        "/repos/example/collection/actions/workflows/9/runs":
                        [run(9, "failure", started="2026-01-09T00:00:00Z", number=11)]}
        api = GitHub()
        api.data = Mock(side_effect=lambda path, params=None: {"workflow_runs": runs_by_path[path]})
        result = collect_integration(api, repo(), workflows, {"checks": [check]})
        self.assertEqual(result["last_run"]["conclusion"], "failure")
        self.assertEqual(result["last_run"]["workflow"], "Integration Weekly")



class CollectionTests(unittest.TestCase):
    def test_grouped_repositories_are_discovered_across_owners(self):
        config = {"repositories": ["example/collection"], "groups": {
            "Cloud": ["example/collection"], "Validated Content": ["other/validated"]
        }}
        api = GitHub()
        with patch.object(api, "data", side_effect=lambda path: repo(path.removeprefix("/repos/"))) as get:
            found = discover(api, config)
        self.assertEqual(get.call_count, 2)
        self.assertEqual([(item["full_name"], item["_dashboard_group"]) for item in found],
                         [("example/collection", "Cloud"), ("other/validated", "Validated Content")])

    def test_group_is_kept_when_github_returns_canonical_repo_name(self):
        api = GitHub()
        with patch.object(api, "data", return_value=repo("example/renamed")):
            found = discover(api, {"groups": {"Cloud": ["example/old-name"]}})
        self.assertEqual(found[0]["_dashboard_group"], "Cloud")

    def test_grouped_private_repo_is_blocked(self):
        api = GitHub()
        with patch.object(api, "data", return_value=repo(private=True)):
            with self.assertRaisesRegex(ValueError, "Refusing"):
                discover(api, {"groups": {"Cloud": ["example/collection"]}})

    def test_ambiguous_domain_and_invalid_grouped_slug_rejected(self):
        for config in ({"groups": {"Cloud": ["example/collection"], "Other": ["EXAMPLE/collection"]}},
                       {"groups": {"Cloud": ["example/repo?bad"]}},
                       {"groups": {"Cloud": "example/collection"}}):
            with self.subTest(config=config), tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / "config.json"
                path.write_text(json.dumps(config))
                with self.assertRaises(ValueError):
                    load_config(path)

    def test_pagination_follows_next_link(self):
        api = GitHub()
        with patch.object(api, "get", side_effect=[([1], "https://api.github.com/items?page=2"), ([2], None)]) as get:
            self.assertEqual(api.pages("/items"), [1, 2])
            self.assertEqual(get.call_args_list[1].args, ("https://api.github.com/items?page=2", None))

    def test_discovery_filters_private_archived_and_excluded_and_deduplicates(self):
        api = GitHub()
        config = {"organizations": ["example"], "repositories": ["example/collection"],
                  "exclude": ["example/dashboard"], "include_forks": False}
        with patch.object(api, "pages", return_value=[repo(), repo("example/dashboard"),
              repo("example/private", private=True), repo("example/archive", archived=True),
              repo("example/fork", fork=True)]), patch.object(api, "data", return_value=repo()):
            self.assertEqual([item["full_name"] for item in discover(api, config)], ["example/collection"])

    def test_explicit_private_repo_aborts_before_collection(self):
        api = GitHub()
        with patch.object(api, "data", return_value=repo(private=True, visibility="private")):
            with self.assertRaisesRegex(ValueError, "Refusing"):
                discover(api, {"repositories": ["example/collection"]})

    def test_private_repo_is_blocked_even_if_directly_passed_to_collector(self):
        with self.assertRaisesRegex(ValueError, "Refusing"):
            collect_repo(GitHub(), repo(private=True), {})

    def test_failed_metric_is_unknown_and_pulls_not_counted_as_issues(self):
        api = GitHub()
        def pages(path, *args, **kwargs):
            if path.endswith("/pulls"):
                raise APIError(403, "Access denied")
            if path.endswith("/issues"):
                return [{"id": 1}, {"id": 2, "pull_request": {}}]
            return []
        def data(path, *args, **kwargs):
            if path.endswith("/releases/latest"):
                raise APIError(404, "No release")
            return []
        with patch.object(api, "pages", side_effect=pages), patch.object(api, "data", side_effect=data):
            result = collect_repo(api, repo(), {})
        self.assertIsNone(result["open_prs"])
        self.assertEqual(result["open_issues"], 1)
        self.assertIsNone(result["release"])
        self.assertEqual(result["errors"], ["Pull requests: Access denied"])

    def test_domain_and_display_name_reach_snapshot_row(self):
        api = GitHub()
        config = {"groups": {"Cloud": ["example/collection"]},
                  "display_names": {"example/collection": "Collection label"}}
        with patch.object(api, "data", return_value=[]), patch.object(api, "pages", return_value=[]):
            row = collect_repo(api, repo(), config)
        self.assertEqual(row["group"], "Cloud")
        self.assertEqual(row["display_name"], "Collection label")

    def test_api_refuses_external_urls_before_sending_token(self):
        with self.assertRaises(ValueError):
            GitHub("test-token").get("https://attacker.example/items")

    def test_invalid_repo_slug_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            path.write_text(json.dumps({"repositories": ["example/repo?token=bad"]}))
            with self.assertRaises(ValueError):
                load_config(path)


if __name__ == "__main__":
    unittest.main()
