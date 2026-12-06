"""Normalize the maintainer-friendly registry to the collector's established config.

All collection-specific facts live together. Legacy config remains readable for
external users and existing detector fixtures; production uses the registry.
"""
import json
import re
from pathlib import Path


def read_relative(config_path, relative):
    if not isinstance(relative, str) or not relative or Path(relative).is_absolute() or '..' in Path(relative).parts:
        raise ValueError('Configuration includes must be relative paths inside config')
    return json.loads((Path(config_path).parent / relative).read_text())


def normalize_config(path, config):
    if not isinstance(config, dict):
        raise ValueError('Configuration must be a JSON object')
    if 'collections_file' not in config:
        return config
    conflicting = {'groups', 'repositories', 'display_names', 'workflows', 'compliance', 'contributors', 'contributors_file'} & set(config)
    if conflicting:
        raise ValueError('Registry configuration cannot also define legacy fields: ' + ', '.join(sorted(conflicting)))
    catalog = read_relative(path, config['collections_file'])
    people = read_relative(path, config.get('people_file'))
    standards = read_relative(path, config.get('standards_file'))
    if not isinstance(catalog, dict) or set(catalog) != {'domains', 'collections'}:
        raise ValueError('Collection registry requires domains and collections')
    domains = catalog['domains']
    if not isinstance(domains, list) or not all(isinstance(d, str) and d.strip() for d in domains) or len(set(domains)) != len(domains):
        raise ValueError('Domains must be distinct non-empty strings')
    if not isinstance(catalog['collections'], list):
        raise ValueError('collections must be a list')
    groups = {domain: [] for domain in domains}
    if __package__:
        from .standard_definitions import CHECKS, validate_definitions
    else:
        from standard_definitions import CHECKS, validate_definitions
    validate_definitions(standards)
    if standards['checks'] != CHECKS:
        raise ValueError('Requirement catalog must match config/standards.json used by the evaluator')
    policy = {key: standards[key] for key in ('minimum_core_version', 'azure_pipelines')}
    policy.update(repository_tiers={}, excluded_repositories={}, powershell_repositories=[], check_providers={}, azure_pipeline_paths={})
    result = {**config, 'groups': groups, 'display_names': {}, 'workflows': {}, 'contributors': {**people, 'assignments': {}}, 'compliance': policy}
    seen = set()
    allowed = {'repository', 'domain', 'kind', 'tier', 'leader', 'backup', 'compliance_exclusion', 'display_name', 'workflows', 'check_providers', 'azure_pipeline_paths'}
    for row in catalog['collections']:
        if not isinstance(row, dict) or set(row) - allowed or not {'repository', 'domain', 'kind', 'leader', 'backup'} <= set(row):
            raise ValueError('Collection entry has missing or unrecognized fields')
        slug = row['repository']
        if not isinstance(slug, str) or not re.fullmatch(r'[\w.-]+/[\w.-]+', slug) or slug.lower() in seen:
            raise ValueError('Collection repository must be a unique owner/repository')
        seen.add(slug.lower())
        if row['domain'] not in groups or row['kind'] not in {'python', 'powershell', 'validated_content', 'addon'}:
            raise ValueError('Collection requires a known domain and kind')
        excluded = row.get('compliance_exclusion')
        if excluded is not None:
            if not isinstance(excluded, str) or not excluded.strip() or 'tier' in row:
                raise ValueError('Excluded collection requires a reason and no tier')
            policy['excluded_repositories'][slug] = excluded
        else:
            tier = row.get('tier')
            if type(tier) is not int or tier not in {1, 2, 3}:
                raise ValueError('Collection requires an explicit compliance tier or exclusion')
            if row['kind'] == 'validated_content' and tier != 2 or row['kind'] == 'addon' or tier == 1 and row['kind'] != 'python' or tier == 2 and row['kind'] not in {'powershell', 'validated_content'}:
                raise ValueError('Collection kind conflicts with the confirmed tier')
            policy['repository_tiers'][slug] = tier
        if row['kind'] == 'powershell':
            policy['powershell_repositories'].append(slug)
        groups[row['domain']].append(slug)
        result['contributors']['assignments'][slug] = {role: row[role] for role in ('leader', 'backup')}
        for key in ('display_name', 'workflows'):
            if key in row:
                result['display_names' if key == 'display_name' else key][slug] = row[key]
        for key in ('check_providers', 'azure_pipeline_paths'):
            if key in row:
                policy[key][slug] = row[key]
    return result
