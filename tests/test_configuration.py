"""Protect the two common maintainer operations and the existing migration results."""
import copy
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from scripts.collect_status import configured_repositories, load_config
from scripts.configuration import normalize_config
from scripts.standard_definitions import DEFINITIONS, validate_definitions

ROOT = Path(__file__).resolve().parents[1]


class ConfigurationTests(unittest.TestCase):
    def setUp(self):
        self.registry = json.loads((ROOT / 'config/collections.json').read_text())

    def load_registry(self, registry):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for filename in ('repos.json', 'people.json', 'standards.json'):
                (root / filename).write_text((ROOT / 'config' / filename).read_text())
            (root / 'collections.json').write_text(json.dumps(registry))
            return load_config(root / 'repos.json')

    def test_registry_has_the_confirmed_scope_and_assignments(self):
        config = self.load_registry(self.registry)
        self.assertEqual(len(configured_repositories(config)), 27)
        self.assertEqual(len(config['compliance']['repository_tiers']), 26)
        self.assertEqual(config['compliance']['repository_tiers']['ansible-collections/azure'], 3)
        self.assertEqual(config['contributors']['assignments']['ansible-collections/microsoft.wsl'], {'leader': 'mikemorency', 'backup': None})
        self.assertIn('ansible/splunk-eda-ta', config['compliance']['excluded_repositories'])

    def test_add_and_remove_collection_requires_only_one_registry_entry(self):
        extra = {**self.registry['collections'][0], 'repository': 'example/new-collection'}
        self.registry['collections'].append(extra)
        config = self.load_registry(self.registry)
        self.assertIn(extra['repository'], configured_repositories(config))
        self.assertEqual(config['contributors']['assignments'][extra['repository']]['leader'], extra['leader'])
        self.assertEqual(config['compliance']['repository_tiers'][extra['repository']], extra['tier'])
        self.registry['collections'].pop()
        self.assertNotIn(extra['repository'], configured_repositories(self.load_registry(self.registry)))

    def test_reject_duplicate_unknown_person_kind_tier_and_typos(self):
        for updates in ({'leader': 'unknown'}, {'tier': 2}, {'kind': 'addon'}, {'tier': None}, {'doamin': 'VMware'}, {'compliance_exclusion': 'excluded'}):
            registry = copy.deepcopy(self.registry)
            registry['collections'][0].update(updates)
            with self.subTest(updates=updates), self.assertRaises(ValueError):
                self.load_registry(registry)
        self.registry['collections'].append(self.registry['collections'][0])
        with self.assertRaises(ValueError):
            self.load_registry(self.registry)

    def test_reject_include_paths_and_legacy_conflicts(self):
        for value in ('../outside.json', '/tmp/outside.json', None):
            with self.assertRaises(ValueError):
                normalize_config(ROOT / 'config/repos.json', {'collections_file': value})
        with self.assertRaises(ValueError):
            normalize_config(ROOT / 'config/repos.json', {'collections_file': 'collections.json', 'groups': {}})

    def test_catalog_rejects_undetected_checks_invalid_tiers_and_targets(self):
        for mode in ('new_check', 'tier', 'target'):
            policy = copy.deepcopy(DEFINITIONS)
            if mode == 'new_check':
                policy['checks']['imaginary'] = copy.deepcopy(policy['checks']['units'] if 'units' in policy['checks'] else policy['checks']['unit_tests'])
            elif mode == 'tier':
                policy['checks']['unit_tests']['tiers']['2'] = 'optional'
            else:
                policy['checks']['unit_tests']['shared_workflow'] = '../arbitrary.yml'
            with self.assertRaises(ValueError):
                validate_definitions(policy)

    def test_missing_counterpart_and_misspelled_fields_do_not_silently_relax_rules(self):
        for edit in ('missing', 'typo', 'duplicate_title'):
            policy = copy.deepcopy(DEFINITIONS)
            if edit == 'missing':
                policy['checks']['unit_tests'].pop('shared_workflow')
            elif edit == 'typo':
                policy['checks']['unit_tests']['shared_worfklow'] = 'units.yml'
            else:
                policy['checks']['unit_tests']['title'] = policy['checks']['certification']['title']
            with self.assertRaises(ValueError):
                validate_definitions(policy)
