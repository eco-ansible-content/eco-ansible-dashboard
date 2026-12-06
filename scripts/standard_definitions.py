"""Data-driven requirement catalog shared by evaluation, tier policy and remediation.

Routine title, counterpart and tier-level updates belong in config/standards.json.
New detection behavior still needs an evaluator and fixture tests.
"""
import json
import re
from pathlib import Path

CATALOG_PATH = Path(__file__).resolve().parents[1] / 'config' / 'standards.json'
DEFINITIONS = json.loads(CATALOG_PATH.read_text())
CHECKS = DEFINITIONS['checks']
LEVELS = {'required', 'recommended', 'informational', 'not_applicable'}


def validate_definitions(definitions):
    if not isinstance(definitions, dict) or not isinstance(definitions.get('checks'), dict):
        raise ValueError('Standards require a checks catalog')
    # Each ID is implemented by a detector. Reject silent additions with no evaluator.
    if set(definitions['checks']) != {'certification', 'unit_tests', 'integration_tests', 'unit_core_versions', 'changelog', 'docs_lint', 'sonarcloud', 'dependabot', 'minimum_core_version', 'workflow_pins'}:
        raise ValueError('New or removed check IDs require an evaluator and regression tests')
    shared_checks = {'certification', 'unit_tests', 'unit_core_versions', 'changelog', 'docs_lint', 'sonarcloud'}
    if len({check.get('title') for check in definitions['checks'].values() if isinstance(check, dict) and isinstance(check.get('title'), str)}) != len(definitions['checks']):
        raise ValueError('Requirement titles must be unique non-empty strings')
    if not re.fullmatch(r'[a-fA-F0-9]{40}', str(definitions.get('reviewed_guide_commit', ''))):
        raise ValueError('reviewed_guide_commit must be the full reviewed guide SHA')
    for key, check in definitions['checks'].items():
        if not isinstance(check, dict):
            raise ValueError('Each standard must be an object')
        if set(check) - {'title', 'tiers', 'shared_workflow'} or (key in shared_checks) != ('shared_workflow' in check):
            raise ValueError('Shared checks require an explicit counterpart; check fields must be recognized')
        if (not isinstance(check, dict) or not isinstance(check.get('title'), str) or not check['title'].strip()
                or set(check.get('tiers', {})) != {'1', '2', '3'}
                or any(level not in LEVELS for level in check['tiers'].values())):
            raise ValueError('Each standard needs a title and explicit levels for tiers 1, 2 and 3')
        target = check.get('shared_workflow')
        if target is not None and (not isinstance(target, str) or not re.fullmatch(r'[\w-]+\.ya?ml', target)):
            raise ValueError('Shared counterpart must be a workflow filename')


validate_definitions(DEFINITIONS)
STANDARD_TITLES = {key: value['title'] for key, value in CHECKS.items()}
CENTRAL_REQUIRED = {key: value['shared_workflow'] for key, value in CHECKS.items() if 'shared_workflow' in value}
CENTRAL_WORKFLOWS = {filename: tuple(key for key, value in CENTRAL_REQUIRED.items() if value == filename)
                     for filename in dict.fromkeys(CENTRAL_REQUIRED.values())}
