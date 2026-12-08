import copy
import json
import tempfile
import unittest
from pathlib import Path

from scripts.collect_status import configured_repositories, load_config
from scripts.contributors import collection_contributors, validate_contributors

ROOT = Path(__file__).parents[1]


class ContributorTests(unittest.TestCase):
    def setUp(self):
        self.config = load_config(ROOT / "config/repos.json")

    def test_every_monitored_repo_has_explicit_roles_and_verified_identities(self):
        mapping = self.config["contributors"]
        self.assertEqual(set(mapping["assignments"]), set(configured_repositories(self.config)))
        self.assertEqual(len(mapping["people"]), 6)
        for slug in configured_repositories(self.config):
            report = collection_contributors(slug, self.config)
            self.assertLessEqual(len(report["people"]), 2)
            self.assertNotEqual(report["status"], "unavailable")
            for person in report["people"]:
                self.assertEqual(person["url"], "https://github.com/" + person["login"])
                self.assertIn("/commit/", person["identity_evidence"])

    def test_iis_has_hen_as_leader_and_missing_backups_stay_explicit(self):
        report = collection_contributors("ansible-collections/microsoft.iis", self.config)
        self.assertEqual(report["status"], "assigned")
        self.assertEqual([p["login"] for p in report["people"]], ["Yaish25491"])
        self.assertEqual(report["unassigned_roles"], ["backup"])
        report = collection_contributors("ansible-collections/microsoft.wsl", self.config)
        self.assertEqual([p["login"] for p in report["people"]], ["mikemorency"])
        self.assertEqual(report["unassigned_roles"], ["backup"])
        report = collection_contributors("ansible-collections/microsoft.ad", self.config)
        self.assertEqual([p["login"] for p in report["people"]], ["ronger4"])
        self.assertEqual(report["unassigned_roles"], ["backup"])

    def test_mariadb_and_validated_content_follow_confirmed_domains(self):
        pairs = [("ansible-collections/ansible.mysql", "ansible-collections/ansible.mariadb"),
                 ("ansible-collections/microsoft.mecm", "redhat-cop/infra.mecm_ops"),
                 ("ansible-collections/google.cloud", "redhat-cop/cloud.gcp_ops")]
        for left, right in pairs:
            self.assertEqual(collection_contributors(left, self.config)["people"], collection_contributors(right, self.config)["people"])

    def test_mysql_and_mariadb_have_mike_as_backup(self):
        for slug in ("ansible-collections/ansible.mysql", "ansible-collections/ansible.mariadb"):
            people = collection_contributors(slug, self.config)["people"]
            self.assertEqual([(person["role"], person["login"]) for person in people],
                             [("leader", "ronger4"), ("backup", "mikemorency")])

    def test_old_or_unmapped_config_remains_unavailable(self):
        report = collection_contributors("example/unmapped", {})
        self.assertEqual(report["status"], "unavailable")
        self.assertEqual(report["unassigned_roles"], [])
        self.assertEqual(report["people"], [])

    def test_identity_and_assignment_validation_rejects_invalid_claims(self):
        original = self.config["contributors"]
        for replacement in (
            {"leader": "unknown-user", "backup": None},
            {"leader": "p3ck", "backup": "p3ck"},
            {"leader": ["p3ck"], "backup": None},
            {"leader": "p3ck"},
        ):
            config = copy.deepcopy(original)
            config["assignments"]["example/repo"] = replacement
            with self.assertRaises(ValueError):
                validate_contributors(config)
        for replacement in ("https://example.com/commit/" + "a"*40, "https://github.com/owner/repo/pull/1", None, 5):
            config = copy.deepcopy(original)
            config["people"]["p3ck"]["evidence_url"] = replacement
            with self.assertRaises(ValueError):
                validate_contributors(config)

    def test_contributor_file_is_relative_to_the_config_not_process_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "people.json").write_text(json.dumps(self.config["contributors"]))
            (root / "repos.json").write_text(json.dumps({"contributors_file": "people.json"}))
            loaded = load_config(root / "repos.json")
            self.assertEqual(loaded["contributors"]["people"]["thekad"]["name"], "Jorge Gallegos")
            for path in ("../people.json", "/tmp/people.json", None):
                (root / "repos.json").write_text(json.dumps({"contributors_file": path}))
                with self.assertRaises(ValueError):
                    load_config(root / "repos.json")


if __name__ == "__main__":
    unittest.main()
