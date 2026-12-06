#!/usr/bin/env python3
"""Validate collection assignments and standards without GitHub access."""
from pathlib import Path

if __package__:
    from .collect_status import configured_repositories, load_config
else:
    from collect_status import configured_repositories, load_config


def main():
    root = Path(__file__).resolve().parents[1]
    config = load_config(root / 'config/repos.json')
    repos = configured_repositories(config)
    print(f'Configuration valid: {len(repos)} monitored repositories; '
          f'{len(config["compliance"]["repository_tiers"])} collection compliance assignments')


if __name__ == '__main__':
    main()
