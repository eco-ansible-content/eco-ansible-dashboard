import base64
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock

from scripts.collect_status import APIError, GitHub, summarize_issues

NOW = datetime(2026, 10, 14, 12, tzinfo=timezone.utc)


def issue(number=1, days=1, **fields):
    return {"number": number, "title": "New issue", "html_url": "https://github.com/example/collection/issues/1",
            "created_at": (NOW - timedelta(days=days)).isoformat(), "updated_at": NOW.isoformat(),
            "state": "open", "labels": [], "assignees": [], "comments": 0, **fields}


def file_response(text):
    return {"type": "file", "encoding": "base64", "size": len(text),
            "content": base64.b64encode(text.encode()).decode()}


class IssueActivityTests(unittest.TestCase):
    def flagged(self, rows, config=None):
        return [entry["number"] for entry in summarize_issues(rows, config or {}, NOW)["needs_triage"]]

    def test_only_open_issues_created_less_than_thirty_days_ago(self):
        rows = [issue(1, 29), issue(2, 30), issue(3, 45), issue(4, 1, pull_request={}),
                issue(5, 1, state="closed"), issue(6, -1)]
        result = summarize_issues(rows, {}, NOW)
        self.assertEqual([entry["number"] for entry in result["needs_triage"]], [1])
        self.assertEqual(result["needs_triage_count"], 1)
        self.assertEqual(result["days"], 30)

    def test_assigned_issues_are_never_flagged(self):
        rows = [issue(1, assignees=[{"login": "someone"}]), issue(2, assignee={"login": "someone"}),
                issue(3, labels=[{"name": "needs-triage"}], assignees=[{}])]
        self.assertEqual(self.flagged(rows), [])

    def test_unlabeled_or_needs_triage_labeled_issues_are_flagged(self):
        rows = [issue(1, 1), issue(2, 2, labels=[{"name": "Needs-Triage"}, {"name": "bug"}]),
                issue(3, 3, labels=[{"name": "bug"}]), issue(4, 4, labels=[{"name": "triaged"}])]
        result = summarize_issues(rows, {}, NOW)
        self.assertEqual([entry["number"] for entry in result["needs_triage"]], [1, 2])
        self.assertEqual([entry["reason"] for entry in result["needs_triage"]], ["No labels", "Needs-triage label"])

    def test_comments_do_not_clear_an_issue(self):
        self.assertEqual(self.flagged([issue(comments=5)]), [1])

    def test_needs_triage_labels_can_be_configured(self):
        config = {"triage": {"needs_triage_labels": ["needs review"]}}
        rows = [issue(1, labels=[{"name": "Needs Review"}]), issue(2, labels=[{"name": "needs-triage"}])]
        self.assertEqual(self.flagged(rows, config), [1])

    def test_newest_issues_come_first(self):
        self.assertEqual(self.flagged([issue(1, 10), issue(2, 2), issue(3, 5)]), [2, 3, 1])

    def test_invalid_dates_are_ignored(self):
        rows = [issue(created_at="unknown"), issue(created_at="2026-10-14T12:00:00")]
        self.assertEqual(summarize_issues(rows, {}, NOW)["needs_triage_count"], 0)


class CompatibilityTests(unittest.TestCase):
    def collect(self, response=None, error=None):
        from scripts.compatibility import collect_compatibility
        api = GitHub()
        if error is not None:
            api.data = Mock(side_effect=error)
        else:
            api.data = Mock(return_value=response)
        return collect_compatibility(api, {"full_name": "example/collection", "default_branch": "main"},
                                     "abc123"), api

    def test_support_declaration_comes_from_runtime_yml(self):
        result, api = self.collect(file_response('requires_ansible: ">=2.16.0"\n'))
        self.assertEqual(result["supported"], ">=2.16.0")
        self.assertIn("https://github.com/example/collection/blob/abc123/meta/runtime.yml",
                      result["supported_source"])
        self.assertEqual(result["notes"], [])
        api.data.assert_called_once()
        self.assertIn("/contents/meta/runtime.yml", api.data.call_args.args[0])

    def test_missing_support_metadata_is_not_inferred_from_anywhere(self):
        result, api = self.collect(file_response("other: value\n"))
        self.assertIsNone(result["supported"])
        self.assertIsNone(result["supported_source"])
        api.data.assert_called_once()

    def test_absent_runtime_yml_is_a_quiet_miss(self):
        def not_found(path, params=None):
            raise APIError(404, "Not found")
        result, _ = self.collect(error=not_found)
        self.assertIsNone(result["supported"])
        self.assertEqual(result["notes"], [])

    def test_unreadable_metadata_is_reported(self):
        def denied(path, params=None):
            raise APIError(403, "Access denied")
        result, _ = self.collect(error=denied)
        self.assertIsNone(result["supported"])
        self.assertEqual(result["notes"], ["Could not read meta/runtime.yml"])

    def test_unparseable_metadata_is_reported(self):
        result, _ = self.collect(file_response("requires_ansible: [broken\n"))
        self.assertIsNone(result["supported"])
        self.assertEqual(result["notes"], ["Could not parse meta/runtime.yml"])

    def test_default_branch_is_used_when_head_sha_is_missing(self):
        from scripts.compatibility import collect_compatibility
        api = GitHub()
        api.data = Mock(return_value=file_response("requires_ansible: '>=2.17.0'\n"))
        result = collect_compatibility(api, {"full_name": "example/collection", "default_branch": "trunk"})
        self.assertEqual(result["supported"], ">=2.17.0")
        self.assertEqual(api.data.call_args.args[1], {"ref": "trunk"})

    def test_collector_metadata_reads_are_cached_per_revision(self):
        from scripts.compatibility import collect_compatibility
        api = GitHub()
        api.data = Mock(return_value=file_response("requires_ansible: '>=2.16.0'\n"))
        first = collect_compatibility(api, {"full_name": "example/collection", "default_branch": "main"}, "abc")
        second = collect_compatibility(api, {"full_name": "example/collection", "default_branch": "main"}, "abc")
        self.assertEqual(first["supported"], second["supported"])
        self.assertEqual(api.data.call_count, 1)


if __name__ == "__main__":
    unittest.main()
